import { Rider } from '../look'

/**
 * The drawing under the status: Oak Mountain's ridge, pines, the start hill
 * and dirt rollers, with a rider who shows how the day is going (D20).
 * Decoration only, so screen readers skip it.
 */

const TILE = 430
const HEIGHT = 150
/** Phones get the drawing as is; wide screens get a longer track. */
const NARROW = TILE
const WIDE = 1000

const COLOR = {
  ridge: '#1c4a39',
  pines: '#24604a',
  dirt: '#a84a2a',
  dirtTop: '#c8643a',
  dirtDark: '#7a3219',
  gate: '#ffd23f',
  post: '#e9efe9',
  rider: '#ffffff',
  helmet: '#ffd23f',
  letDown: '#e6e9ef',
  letDownHelmet: '#c9b26a',
}

const RIDGE =
  'M0 70 C40 52 70 58 100 48 C135 36 160 44 190 34 C225 22 255 30 285 26 C320 22 350 34 380 30 C400 28 418 34 430 32 L430 150 L0 150Z'
const PINES =
  'M0 92 L8 78 L12 86 L18 70 L25 86 L30 80 L36 92 L44 74 L50 88 L58 66 L66 88 L72 80 L80 92 L88 76 L95 90 L104 70 L112 90 L120 84 L128 92 C170 86 250 86 300 92 L306 80 L312 88 L320 68 L328 88 L334 82 L342 92 L350 74 L358 90 L366 72 L374 90 L382 84 L390 92 L398 76 L406 90 L414 70 L422 90 L430 84 L430 150 L0 150Z'

/** Rollers from `from` toward the right edge, as path segments. */
function rollers(from: number, width: number): string {
  const heights = [12, 14, 16, 20]
  const ground = 132
  let path = ''
  let x = from
  for (let i = 0; x + 64 <= width - 20; i++, x += 64) {
    const top = ground - heights[i % heights.length]
    path += ` C${x + 12} ${ground} ${x + 20} ${top} ${x + 32} ${top} C${x + 44} ${top} ${x + 52} ${ground} ${x + 64} ${ground}`
  }
  return path
}

/** The ridge and pines, mirrored every other tile so the seams line up. */
function Hills({ width }: { width: number }) {
  const tiles = Math.ceil(width / TILE)
  return (
    <>
      {Array.from({ length: tiles }, (_, i) => (
        <g
          key={i}
          transform={
            i % 2 === 0
              ? `translate(${i * TILE} 0)`
              : `translate(${(i + 1) * TILE} 0) scale(-1 1)`
          }
        >
          <path d={RIDGE} fill={COLOR.ridge} />
          <path d={PINES} fill={COLOR.pines} />
        </g>
      ))}
    </>
  )
}

function Track({ width, rider }: { width: number; rider: Rider }) {
  const raceDay = rider === Rider.GATE
  // Race day gets a bigger start hill, for the rider to sit on.
  const hillEnd = raceDay ? 214 : 118
  const bumps = rollers(hillEnd, width)
  return (
    <>
      <path
        d={`M0 132 L${hillEnd} 132${bumps} L${width} 132 L${width} 150 L0 150Z`}
        fill={COLOR.dirt}
      />
      <path
        d={`M${hillEnd} 132${bumps} L${width} 132`}
        fill="none"
        stroke={COLOR.dirtTop}
        strokeWidth="3"
      />
      <rect x="0" y="142" width={width} height="8" fill={COLOR.dirtDark} />
      {raceDay ? (
        <>
          <path d="M0 72 L124 72 L214 134 L0 134Z" fill={COLOR.dirtDark} />
          <path
            d="M0 72 L124 72 L214 134 L206 134 L122 76 L0 76Z"
            fill={COLOR.dirtTop}
          />
          <g fill={COLOR.gate}>
            <path d="M10 72 V50 L24 54 L10 58" />
            <path d="M34 72 V52 L46 56 L34 60" />
          </g>
          <g stroke={COLOR.post} strokeWidth="1.6">
            <path d="M10 72 V50" />
            <path d="M34 72 V52" />
          </g>
          <rect x="124" y="44" width="6" height="28" rx="1" fill={COLOR.gate} />
          <rect x="121" y="70" width="12" height="4" fill={COLOR.post} />
        </>
      ) : (
        <>
          <path d="M0 96 L46 96 L118 132 L0 132Z" fill={COLOR.dirtDark} />
          <path
            d="M0 96 L46 96 L118 132 L112 132 L44 100 L0 100Z"
            fill={COLOR.dirtTop}
          />
          <rect x="10" y="80" width="5" height="16" fill={COLOR.post} />
          <rect x="38" y="80" width="5" height="16" fill={COLOR.post} />
          <rect x="8" y="76" width="37" height="5" rx="1" fill={COLOR.gate} />
        </>
      )}
    </>
  )
}

/** A BMX bike, wheels on the ground at y = -7.5 below the origin. */
function Bike() {
  return (
    <>
      <circle cx="-14" cy="-7.5" r="7.5" />
      <circle cx="14" cy="-7.5" r="7.5" />
      <path d="M-14 -7.5 L-3 -7.5 L8 -17 L14 -7.5 M-3 -7.5 L-6 -16 M8 -17 L7 -21 L11 -22" />
    </>
  )
}

function Figure({ width, rider }: { width: number; rider: Rider }) {
  const line = {
    fill: 'none',
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  if (rider === Rider.GATE) {
    return (
      <g
        transform="translate(88 72) scale(1.55)"
        stroke={COLOR.rider}
        strokeWidth="2.2"
        {...line}
      >
        <Bike />
        <path d="M-2 -9 L3 -17 L-6 -24" strokeWidth="2.6" />
        <path d="M-6 -24 C-2 -29 3 -31 7 -30" strokeWidth="3" />
        <path d="M7 -29.5 L11 -22" />
        <circle
          cx="10"
          cy="-34"
          r="4"
          fill={COLOR.helmet}
          stroke={COLOR.helmet}
        />
      </g>
    )
  }
  if (rider === Rider.DIG) {
    return (
      <g
        transform={`translate(${width - 160} 145) scale(1.9)`}
        stroke={COLOR.rider}
        strokeWidth="2"
        {...line}
      >
        <Bike />
        {/* The shovel, its blade biting into a pile of dirt. */}
        <path
          d="M49 0 Q61 -11 74 0Z"
          fill={COLOR.dirtTop}
          stroke={COLOR.dirtTop}
          strokeWidth="1"
        />
        <path d="M35 -31 L54 -7" stroke={COLOR.post} strokeWidth="1.8" />
        <path
          d="M51 -9 L59 -3 L57 1 L49 -5Z"
          fill={COLOR.post}
          stroke={COLOR.post}
          strokeWidth="1"
        />
        <g fill={COLOR.dirtTop} stroke="none">
          <circle cx="63" cy="-16" r="1.7" />
          <circle cx="68" cy="-11" r="1.3" />
          <circle cx="59" cy="-20" r="1.1" />
        </g>
        {/* Knees bent, bent over the shovel. */}
        <path d="M23 0 L27 -9 L31 -17 L39 -9 L42 0" />
        <path d="M31 -17 L42 -27" strokeWidth="2.8" />
        <path d="M42 -27 L38 -27.5 M42 -27 L44.5 -18.5" />
        <circle
          cx="46"
          cy="-31"
          r="4"
          fill={COLOR.helmet}
          stroke={COLOR.helmet}
        />
      </g>
    )
  }
  if (rider === Rider.LET_DOWN) {
    return (
      <g
        transform={`translate(${width - 144} 145) scale(1.9)`}
        stroke={COLOR.letDown}
        strokeWidth="2"
        {...line}
      >
        <Bike />
        <path d="M27 0 L30 -18 L33 0" />
        <path d="M30 -18 C30 -26 28 -32 23 -35" strokeWidth="2.8" />
        <path d="M24 -34 L11 -23.5" />
        <path d="M25 -33 C28 -29 30 -25 30.5 -20" />
        <circle
          cx="19.5"
          cy="-33.5"
          r="4"
          fill={COLOR.letDownHelmet}
          stroke={COLOR.letDownHelmet}
        />
      </g>
    )
  }
  return (
    <>
      <g
        stroke={COLOR.rider}
        strokeOpacity=".5"
        strokeWidth="2"
        strokeLinecap="round"
        transform={`translate(${width - TILE} 0)`}
      >
        <path d="M282 92 L304 84" />
        <path d="M276 104 L298 98" />
        <path d="M286 114 L302 110" />
      </g>
      <g
        transform={`translate(${width - 94} 60) rotate(-16) scale(1.7)`}
        stroke={COLOR.rider}
        strokeWidth="2.4"
        {...line}
      >
        <circle cx="-13" cy="12" r="7.5" />
        <circle cx="15" cy="12" r="7.5" />
        <path d="M-13 12 L-2 12 L9 2 L15 12 M-2 12 L-6 3 M9 2 L8 -3 L12 -4" />
        <path d="M-5 4 L-1 -7 L9 -5" strokeWidth="3.2" />
        <path d="M-1 -7 L2 -13" />
        <circle
          cx="3"
          cy="-17"
          r="3.8"
          fill={COLOR.helmet}
          stroke={COLOR.helmet}
        />
      </g>
    </>
  )
}

function Drawing({
  width,
  rider,
  className,
}: {
  width: number
  rider: Rider
  className: string
}) {
  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${HEIGHT}`}
      aria-hidden="true"
      focusable="false"
    >
      <g className="scene__land">
        <Hills width={width} />
        <Track width={width} rider={rider} />
      </g>
      <Figure width={width} rider={rider} />
    </svg>
  )
}

export function Scene({ rider }: { rider: Rider }) {
  return (
    <div className="scene">
      <Drawing width={NARROW} rider={rider} className="scene__narrow" />
      <Drawing width={WIDE} rider={rider} className="scene__wide" />
    </div>
  )
}
