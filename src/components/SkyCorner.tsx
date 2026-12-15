import { CornerSky, cornerPicture } from '../../shared/skyCorner'
import { reducedMotion } from '../reducedMotion'
import type { WeatherState } from '../useWeather'
import { SkyWords } from './skyWords'
import { WEATHER_HEADING_ID } from './WeatherPanel'

/** Moved into the corner when the cloud passes in front (partly cloudy). */
const BEHIND = 'translate(16 -12)'
const MOON_BEHIND = 'translate(20 -14)'
const CLOUD_IN_FRONT = 'translate(-16 40)'

/** The sun's rays, every 30°, from 62 to 84 out from its middle at (172, 28). */
const RAYS =
  'M234 28H256M225.7 59L244.7 70M203 81.7L214 100.7M172 90V112M141 81.7L130 100.7M118.3 59L99.3 70M110 28H88M118.3 -3L99.3 -14M141 -25.7L130 -44.7M172 -34V-56M203 -25.7L214 -44.7M225.7 -3L244.7 -14'
/** A crescent: a circle at (158, 42) with one at (184, 20) cut out of it. */
const CRESCENT =
  'M201.89 55.78A46 46 0 1 1 151.67 -3.56A40 40 0 0 0 201.89 55.78Z'
const CLOUD =
  'M44 112H220V20H170A30 30 0 0 0 118 38A32 32 0 0 0 62 66A24 24 0 0 0 44 112Z'
const DROPS = [
  'M80 126l-6 16',
  'M110 132l-6 16',
  'M140 124l-6 16',
  'M170 132l-6 16',
  'M96 158l-6 16',
]
/** A cold rain's drops, kept left of the cold thermometer and its shiver lines. */
const DROPS_BESIDE_THERMOMETER = [
  'M56 126l-6 16',
  'M86 132l-6 16',
  'M116 124l-6 16',
  'M72 158l-6 16',
  'M102 160l-6 16',
]
const BOLT = '132,108 110,150 126,150 112,190 154,138 136,138 148,108'
/** Cartoon wind, blowing in from the right edge with curls at the ends. */
const WIND = [
  'M210 132H96C82 132 80 116 92 114C100 113 102 122 96 124',
  'M210 150H64',
  'M210 168H118C104 168 102 184 114 186C122 187 124 178 118 176',
]
/** A six-armed snowflake at (x, y), arms r long. */
function flake([x, y, r]: readonly [number, number, number]): string {
  const dx = r / 2
  const dy = +((r * Math.sqrt(3)) / 2).toFixed(1)
  return `M${x - r} ${y}H${x + r}M${x - dx} ${y - dy}L${x + dx} ${y + dy}M${x - dx} ${y + dy}L${x + dx} ${y - dy}`
}
/** Plenty of flakes under the cloud, big and small (user, 2026-12-15). */
const FLAKES = (
  [
    [34, 128, 11],
    [70, 146, 8],
    [102, 126, 10],
    [134, 150, 9],
    [168, 128, 11],
    [190, 156, 7],
    [46, 162, 9],
    [86, 166, 10],
    [122, 172, 7],
    [156, 164, 10],
    [186, 172, 7],
  ] as const
).map(flake)
/** Each flake starts falling this long after the one before. */
const FLAKE_STAGGER_S = 0.37
/** Shiver lines either side of the cold thermometer. */
const SHIVER = [
  'M152 126l-8 -4',
  'M150 140h-9',
  'M152 154l-8 4',
  'M192 126l6 -3',
  'M194 140h5',
  'M192 154l6 3',
]

/**
 * Lines drawn twice: a dark edge, so they read over a light cloud, then the
 * line. With a stagger, each line's animation starts that much after the last.
 */
function Edged({
  paths,
  className,
  stagger,
}: {
  paths: string[]
  className: string
  stagger?: number
}) {
  const lines = paths.map((d, i) => (
    <path
      key={d}
      d={d}
      style={
        stagger
          ? { animationDelay: `${-(i * stagger).toFixed(2)}s` }
          : undefined
      }
    />
  ))
  return (
    <>
      <g className={`${className} sky-corner__edge`}>{lines}</g>
      <g className={className}>{lines}</g>
    </>
  )
}

/**
 * A thermometer standing at x, its mercury up to top (lower is colder). A
 * dark edge under it, as the wind has, keeps it in front of a cloud the same
 * colour as its glass (user, 2026-12-15).
 */
function Thermometer({ x, top }: { x: number; top: number }) {
  return (
    <>
      <rect
        className="sky-corner__thermo-edge"
        x={x - 8}
        y="118"
        width="16"
        height="40"
        rx="8"
      />
      <circle className="sky-corner__thermo-edge" cx={x} cy="162" r="11" />
      <rect
        className="sky-corner__glass"
        x={x - 8}
        y="118"
        width="16"
        height="40"
        rx="8"
      />
      <circle className="sky-corner__bulb" cx={x} cy="162" r="11" />
      <rect
        className="sky-corner__mercury"
        x={x - 3.5}
        y={top}
        width="7"
        height={162 - top}
        rx="3.5"
      />
    </>
  )
}

/**
 * The weather at the track now, drawn large and faint hanging off the top
 * right corner of the front page (user, 2026-12-14), behind the status. A
 * tap takes you down to the weather.
 */
export function SkyCorner({ weather }: { weather: WeatherState }) {
  if (typeof weather !== 'object') return null
  const picture = cornerPicture(weather.now)
  if (!picture) return null
  const { sky } = picture
  const partly = sky === CornerSky.PARTLY || sky === CornerSky.MOON_PARTLY
  const sun = sky === CornerSky.SUN || sky === CornerSky.PARTLY
  const moon = sky === CornerSky.MOON || sky === CornerSky.MOON_PARTLY
  const cloud =
    partly ||
    sky === CornerSky.CLOUD ||
    sky === CornerSky.RAIN ||
    sky === CornerSky.STORM

  const showWeather = () => {
    const heading = document.getElementById(WEATHER_HEADING_ID)
    heading?.scrollIntoView({
      behavior: reducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    })
    heading?.focus({ preventScroll: true })
  }

  return (
    <>
      <div className="sky-corner" data-sky={sky} aria-hidden="true">
        <svg viewBox="0 0 200 200" focusable="false">
          {sun && (
            <g data-part="sun" transform={partly ? BEHIND : undefined}>
              <path className="sky-corner__rays" d={RAYS} />
              <circle className="sky-corner__sun" cx="172" cy="28" r="50" />
            </g>
          )}
          {moon && (
            <g data-part="moon" transform={partly ? MOON_BEHIND : undefined}>
              <path className="sky-corner__moon" d={CRESCENT} />
            </g>
          )}
          {cloud && (
            <g
              data-part="cloud"
              transform={partly ? CLOUD_IN_FRONT : undefined}
            >
              <path
                className={[
                  'sky-corner__cloud',
                  sky === CornerSky.STORM && 'sky-corner__cloud--storm',
                  picture.night && 'sky-corner__cloud--night',
                ]
                  .filter(Boolean)
                  .join(' ')}
                d={CLOUD}
              />
            </g>
          )}
          {picture.drops && (
            <g data-part="drops" className="sky-corner__drops">
              {(picture.cold ? DROPS_BESIDE_THERMOMETER : DROPS).map((d) => (
                <path key={d} d={d} />
              ))}
            </g>
          )}
          {sky === CornerSky.STORM && (
            <polygon
              data-part="bolt"
              className="sky-corner__bolt"
              points={BOLT}
            />
          )}
          {sky === CornerSky.FOG && (
            <g data-part="fog" className="sky-corner__fog">
              <path d="M70 40H220M90 100H220" />
              <path d="M40 70H220M60 130H220" />
            </g>
          )}
          {picture.windy && (
            <g data-part="wind">
              <Edged paths={WIND} className="sky-corner__wind" />
            </g>
          )}
          {picture.hot && (
            <g data-part="heat" className="sky-corner__heat">
              <path
                className="sky-corner__wave"
                d="M164 122q4 5 0 10q-4 5 0 10"
              />
              <path
                className="sky-corner__wave"
                d="M152 132q4 5 0 10q-4 5 0 10"
              />
              <Thermometer x={186} top={130} />
            </g>
          )}
          {picture.cold && (
            <g data-part="cold" className="sky-corner__cold">
              <g className="sky-corner__shiver">
                {SHIVER.map((d) => (
                  <path key={d} d={d} />
                ))}
              </g>
              <g className="sky-corner__shaking">
                <Thermometer x={172} top={150} />
              </g>
            </g>
          )}
          {picture.snow && (
            <g data-part="snow">
              <Edged
                paths={FLAKES}
                className="sky-corner__flakes"
                stagger={FLAKE_STAGGER_S}
              />
            </g>
          )}
        </svg>
      </div>
      <button
        type="button"
        className="sky-corner__tap"
        aria-label={SkyWords.tap(weather.now.label, weather.now.temperature)}
        onClick={showWeather}
      />
    </>
  )
}
