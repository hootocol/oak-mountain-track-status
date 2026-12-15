// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Sky, type Weather } from '../../shared/weather'
import { SkyCorner } from './SkyCorner'
import { SkyWords } from './skyWords'
import { WEATHER_HEADING_ID } from './WeatherPanel'

/** The weather at the track: a mild, still, clear day unless changed. */
const weather = (now: Partial<Weather['now']> = {}): Weather => ({
  now: {
    temperature: 65,
    label: 'Clear',
    windMph: 5,
    sky: Sky.CLEAR,
    isDay: true,
    rainMeasured: false,
    ...now,
  },
  rainLast24h: 0,
  days: [],
  rainDays: [],
})

/** The parts of the picture drawn, in order. */
const parts = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-part]')].map((part) =>
    part.getAttribute('data-part'),
  )

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("the weather picture in the front page's corner (user, 2026-12-14)", () => {
  it('draws the sky now, hidden from screen readers', () => {
    const { container } = render(<SkyCorner weather={weather()} />)
    const picture = container.querySelector('.sky-corner')!
    expect(picture).toHaveAttribute('aria-hidden', 'true')
    expect(picture).toHaveAttribute('data-sky', 'sun')
    expect(parts(container)).toEqual(['sun'])
  })

  it('puts the sun behind the cloud when partly cloudy, and the moon at night', () => {
    const partly = render(<SkyCorner weather={weather({ sky: Sky.PARTLY })} />)
    expect(parts(partly.container)).toEqual(['sun', 'cloud'])
    partly.unmount()
    const night = render(
      <SkyCorner weather={weather({ sky: Sky.PARTLY, isDay: false })} />,
    )
    expect(parts(night.container)).toEqual(['moon', 'cloud'])
  })

  it('adds drops only for measured rain, and the bolt for a storm', () => {
    const forecast = render(<SkyCorner weather={weather({ sky: Sky.RAIN })} />)
    expect(parts(forecast.container)).toEqual(['cloud'])
    forecast.unmount()
    const storm = render(
      <SkyCorner weather={weather({ sky: Sky.STORM, rainMeasured: true })} />,
    )
    expect(parts(storm.container)).toEqual(['cloud', 'drops', 'bolt'])
    expect(storm.container.querySelector('.sky-corner__cloud')).toHaveClass(
      'sky-corner__cloud--storm',
    )
  })

  it('darkens the cloud after sunset (user, 2026-12-14)', () => {
    const night = render(
      <SkyCorner weather={weather({ sky: Sky.CLOUDY, isDay: false })} />,
    )
    expect(night.container.querySelector('.sky-corner__cloud')).toHaveClass(
      'sky-corner__cloud--night',
    )
    night.unmount()
    const day = render(<SkyCorner weather={weather({ sky: Sky.CLOUDY })} />)
    expect(day.container.querySelector('.sky-corner__cloud')).not.toHaveClass(
      'sky-corner__cloud--night',
    )
  })

  it('adds wind, heat and cold on top of the sky', () => {
    const hot = render(
      <SkyCorner weather={weather({ windMph: 15, temperature: 88 })} />,
    )
    expect(parts(hot.container)).toEqual(['sun', 'wind', 'heat'])
    hot.unmount()
    const cold = render(
      <SkyCorner weather={weather({ sky: Sky.FOG, temperature: 40 })} />,
    )
    expect(parts(cold.container)).toEqual(['fog', 'cold'])
  })

  it('shows a cold day as a low, blue, shivering thermometer (user, 2026-12-15)', () => {
    const { container } = render(
      <SkyCorner weather={weather({ temperature: 30 })} />,
    )
    const cold = container.querySelector('[data-part="cold"]')!
    expect(cold).toHaveClass('sky-corner__cold')
    expect(cold.querySelector('.sky-corner__bulb')).not.toBeNull()
    expect(cold.querySelectorAll('.sky-corner__shiver path').length).toBe(6)
    // Low: the cold mercury is shorter than the hot.
    const height = (c: Element) =>
      Number(c.querySelector('.sky-corner__mercury')!.getAttribute('height'))
    const hot = render(<SkyCorner weather={weather({ temperature: 90 })} />)
    expect(height(cold)).toBeLessThan(
      height(hot.container.querySelector('[data-part="heat"]')!),
    )
    expect(container.querySelector('.sky-corner__flakes')).toBeNull()
  })

  it('edges the thermometer dark, so it shows in front of a cloud (user, 2026-12-15)', () => {
    const { container } = render(
      <SkyCorner weather={weather({ sky: Sky.CLOUDY, temperature: 30 })} />,
    )
    const cold = container.querySelector('[data-part="cold"]')!
    // The edge is drawn first, under the glass and the bulb.
    const shapes = [...cold.querySelectorAll('rect, circle')].map((shape) =>
      shape.getAttribute('class'),
    )
    expect(shapes.slice(0, 2)).toEqual([
      'sky-corner__thermo-edge',
      'sky-corner__thermo-edge',
    ])
    expect(shapes).toContain('sky-corner__glass')
  })

  it('snows plenty of flakes, falling one after another (user, 2026-12-15)', () => {
    const { container } = render(
      <SkyCorner weather={weather({ sky: Sky.SNOW, temperature: 30 })} />,
    )
    expect(parts(container)).toEqual(['cloud', 'snow'])
    const flakes = [
      ...container.querySelectorAll(
        '.sky-corner__flakes:not(.sky-corner__edge) path',
      ),
    ] as SVGPathElement[]
    expect(flakes.length).toBeGreaterThanOrEqual(10)
    const delays = new Set(flakes.map((flake) => flake.style.animationDelay))
    expect(delays.size).toBe(flakes.length)
    // Room under the lowest flake for its fall, so none is cut off.
    const lowest = Math.max(
      ...flakes.flatMap((flake) =>
        [...flake.getAttribute('d')!.matchAll(/[ML][\d.]+ ([\d.]+)/g)].map(
          (point) => Number(point[1]),
        ),
      ),
    )
    expect(lowest).toBeLessThanOrEqual(180)
  })

  it('keeps a cold rain’s drops clear of the thermometer', () => {
    const { container } = render(
      <SkyCorner
        weather={weather({
          sky: Sky.RAIN,
          rainMeasured: true,
          temperature: 38,
        })}
      />,
    )
    expect(parts(container)).toEqual(['cloud', 'drops', 'cold'])
    const startX = [
      ...container.querySelectorAll('[data-part="drops"] path'),
    ].map((drop) => Number(drop.getAttribute('d')!.match(/^M([\d.]+)/)![1]))
    expect(startX).toHaveLength(5)
    // The shiver lines start at x 141.
    for (const x of startX) expect(x).toBeLessThanOrEqual(130)
  })

  it("shows nothing until the weather's in, or for weather it can't name", () => {
    for (const state of ['loading', 'unavailable'] as const) {
      const { container, unmount } = render(<SkyCorner weather={state} />)
      expect(container).toBeEmptyDOMElement()
      unmount()
    }
    const { container } = render(<SkyCorner weather={weather({ sky: null })} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('takes a tap down to the weather (user, 2026-12-14)', async () => {
    const heading = document.createElement('h2')
    heading.id = WEATHER_HEADING_ID
    heading.tabIndex = -1
    document.body.append(heading)
    const scrolled = vi.fn()
    heading.scrollIntoView = scrolled
    render(<SkyCorner weather={weather({ temperature: 87 })} />)
    await userEvent.click(
      screen.getByRole('button', { name: SkyWords.tap('Clear', 87) }),
    )
    expect(scrolled).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'start',
    })
    expect(heading).toHaveFocus()
    heading.remove()
  })

  it('jumps without sliding for anyone who turned motion off', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const heading = document.createElement('h2')
    heading.id = WEATHER_HEADING_ID
    document.body.append(heading)
    const scrolled = vi.fn()
    heading.scrollIntoView = scrolled
    render(<SkyCorner weather={weather()} />)
    await userEvent.click(screen.getByRole('button'))
    expect(scrolled).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' })
    heading.remove()
  })
})
