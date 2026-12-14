import { describe, expect, it } from 'vitest'
import {
  COLD_F,
  FAIR_RAIN_PERCENT,
  HOT_F,
  LIKELY_RAIN_PERCENT,
  OpenChance,
  ADDS_UP_IN,
  RULES_IN_WORDS,
  SUNNY_SHARE,
  SUNNY_WINDY_WETTING_IN,
  WETTING_IN,
  WINDY_MPH,
  openChances,
  type DayChance,
} from './trackDrying'
import type { RainDay } from './weather'

const TODAY = '2026-12-16'

/** A day, `n` days from today; dry and mild unless said. */
const day = (n: number, over: Partial<RainDay> = {}): RainDay => ({
  date: new Date(Date.parse(`${TODAY}T12:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10),
  rain: 0,
  high: 65,
  chance: 0,
  nightRain: 0,
  ...over,
})

/** A week back to 5 days ahead, with some days changed. */
function week(changes: Record<number, Partial<RainDay>> = {}): RainDay[] {
  return Array.from({ length: 13 }, (_, i) => day(i - 7, changes[i - 7]))
}

const on = (chances: DayChance[], n: number) =>
  chances.find((c) => c.date === day(n).date)!

describe('the chances the track is open (D32)', () => {
  it('gives today and each day ahead', () => {
    const chances = openChances(week(), TODAY)
    expect(chances.map((c) => c.date)).toEqual(
      [0, 1, 2, 3, 4, 5].map((n) => day(n).date),
    )
    expect(chances.every((c) => c.chance === OpenChance.LIKELY_OPEN)).toBe(true)
  })

  it('keeps a cold track closed for 4 days after heavy rain', () => {
    const cold = { high: 45 }
    const days = week({
      [-1]: { rain: 1.5, high: 45 },
      0: cold,
      1: cold,
      2: cold,
      3: cold,
    })
    const chances = openChances(days, TODAY)
    expect(on(chances, 0).chance).toBe(OpenChance.LIKELY_CLOSED)
    expect(on(chances, 0).why).toContain('1.5 in of rain')
    expect(on(chances, 1).chance).toBe(OpenChance.LIKELY_CLOSED)
    // 3 of the 4 days' drying: maybe.
    expect(on(chances, 2).chance).toBe(OpenChance.UNSURE)
    expect(on(chances, 3).chance).toBe(OpenChance.LIKELY_OPEN)
  })

  it('dries a moderate rain in a day when hot, two when mild', () => {
    const hot = week({ [-1]: { rain: 0.7, high: 85 }, 0: { high: 85 } })
    expect(on(openChances(hot, TODAY), 0).chance).toBe(OpenChance.LIKELY_OPEN)
    const mild = week({ [-1]: { rain: 0.7 } })
    expect(on(openChances(mild, TODAY), 0).chance).toBe(
      OpenChance.LIKELY_CLOSED,
    )
    expect(on(openChances(mild, TODAY), 1).chance).toBe(OpenChance.LIKELY_OPEN)
  })

  it('counts each dry day at its own temperature', () => {
    // A moderate rain, then a mild day (half its drying) and a hot one (all).
    const days = week({ [-2]: { rain: 0.7 }, 0: { high: 85 } })
    expect(on(openChances(days, TODAY), 0).chance).toBe(OpenChance.LIKELY_OPEN)
    // Two mild days do it too; one doesn't.
    expect(
      on(openChances(week({ [-1]: { rain: 0.7 } }), TODAY), 0).chance,
    ).toBe(OpenChance.LIKELY_CLOSED)
  })

  it('lets a little rain go by: under 0.2 in, on any day (user, 2026-12-14)', () => {
    const after = (rain: number, high: number) =>
      on(openChances(week({ [-1]: { rain, high }, 0: { high } }), TODAY), 0)
        .chance
    expect(after(0.19, 85)).toBe(OpenChance.LIKELY_OPEN)
    expect(after(0.19, 65)).toBe(OpenChance.LIKELY_OPEN)
    expect(after(0.12, 45)).toBe(OpenChance.LIKELY_OPEN)
    expect(after(0.19, 45)).toBe(OpenChance.LIKELY_OPEN)
    // Enough to close it, then a cold day: still wet.
    expect(after(0.2, 45)).toBe(OpenChance.LIKELY_CLOSED)
  })

  it('closes it for rain the night before: 0.2 in hot, mild or cold (user, 2026-12-14)', () => {
    const night = (nightRain: number, high: number) =>
      on(openChances(week({ 0: { nightRain, high } }), TODAY), 0)
    for (const high of [85, 65, 45]) {
      expect(night(0.2, high).chance).toBe(OpenChance.LIKELY_CLOSED)
      expect(night(0.19, high).chance).toBe(OpenChance.LIKELY_OPEN)
    }
    // 0.21 in overnight on a mild day, not sunny and windy: still closed.
    expect(night(0.21, 65).chance).toBe(OpenChance.LIKELY_CLOSED)
    expect(night(0.2, 65).why).toContain('0.2 in of rain overnight')
  })

  it('reads the forecast: likely rain closes it, a fair chance makes it uncertain', () => {
    const likely = week({ 1: { rain: 0.4, chance: 70 } })
    expect(on(openChances(likely, TODAY), 1)).toMatchObject({
      chance: OpenChance.LIKELY_CLOSED,
    })
    expect(on(openChances(likely, TODAY), 1).why).toContain('70%')
    const fair = week({ 1: { rain: 0.4, chance: 40 } })
    expect(on(openChances(fair, TODAY), 1).chance).toBe(OpenChance.UNSURE)
    const slight = week({ 1: { rain: 0.4, chance: 20 } })
    expect(on(openChances(slight, TODAY), 1).chance).toBe(
      OpenChance.LIKELY_OPEN,
    )
    const sprinkle = week({ 1: { rain: 0.05, chance: 70 } })
    expect(on(openChances(sprinkle, TODAY), 1).chance).toBe(
      OpenChance.LIKELY_OPEN,
    )
  })

  it('keeps it wet after forecast rain, as after rain that fell', () => {
    const days = week({ 1: { rain: 1.2, chance: 80 } })
    const chances = openChances(days, TODAY)
    expect(on(chances, 2).chance).toBe(OpenChance.LIKELY_CLOSED)
    expect(on(chances, 4).chance).toBe(OpenChance.LIKELY_OPEN)
  })

  it('starts the drying over when more rain comes, at the total', () => {
    // Two moderate rains add up to a heavy one: 3 mild days, not 2.
    const days = week({ [-2]: { rain: 0.6 }, [-1]: { rain: 0.6 } })
    const chances = openChances(days, TODAY)
    expect(on(chances, 0).why).toContain('1.2 in of rain')
    expect(on(chances, 1).chance).toBe(OpenChance.UNSURE)
    expect(on(chances, 2).chance).toBe(OpenChance.LIKELY_OPEN)
  })

  it("won't call it open when recent rain isn't known", () => {
    const unknown = week({ [-1]: { rain: null, high: null } })
    const today = on(openChances(unknown, TODAY), 0)
    expect(today.chance).toBe(OpenChance.UNSURE)
    expect(today.why).toContain("isn't known")
    // Long enough ago that even heavy rain would have dried by now.
    const longAgo = week({ [-6]: { rain: null } })
    expect(on(openChances(longAgo, TODAY), 0).chance).toBe(
      OpenChance.LIKELY_OPEN,
    )
    expect(openChances([], TODAY)).toEqual([])
  })

  it('reads rain forecast for the night before a day ahead', () => {
    // Tonight's rain closes tomorrow, as last night's closes today.
    const tonight = week({ 1: { nightRain: 0.3 }, 0: { chance: 70 } })
    const tomorrow = on(openChances(tonight, TODAY), 1)
    expect(tomorrow.chance).toBe(OpenChance.LIKELY_CLOSED)
    expect(tomorrow.why).toContain('0.3 in of rain overnight')
    const maybe = week({ 1: { nightRain: 0.3 }, 0: { chance: 40 } })
    expect(on(openChances(maybe, TODAY), 1).chance).toBe(OpenChance.UNSURE)
    const unlikely = week({ 1: { nightRain: 0.3 }, 0: { chance: 10 } })
    expect(on(openChances(unlikely, TODAY), 1).chance).toBe(
      OpenChance.LIKELY_OPEN,
    )
  })
})

// Sun and wind dry the track faster (user, 2026-12-14).
describe('sunny and windy days (D32)', () => {
  const sunnyWindy = { sun: SUNNY_SHARE, windMph: WINDY_MPH }

  it('lets more rain go by on a sunny, windy mild or cold day: 0.25 in', () => {
    const night = (nightRain: number, over: Partial<RainDay>) =>
      on(openChances(week({ 0: { nightRain, ...over } }), TODAY), 0).chance
    for (const high of [65, 45]) {
      expect(night(0.21, { high, ...sunnyWindy })).toBe(OpenChance.LIKELY_OPEN)
      expect(night(0.24, { high, ...sunnyWindy })).toBe(OpenChance.LIKELY_OPEN)
      expect(night(0.25, { high, ...sunnyWindy })).toBe(
        OpenChance.LIKELY_CLOSED,
      )
    }
    // A hot day stays at 0.2 in.
    expect(night(0.21, { high: 85, ...sunnyWindy })).toBe(
      OpenChance.LIKELY_CLOSED,
    )
    // Sunny and windy both: sun alone, or wind alone, isn't enough.
    expect(night(0.21, { sun: 1, windMph: WINDY_MPH - 1 })).toBe(
      OpenChance.LIKELY_CLOSED,
    )
    expect(night(0.21, { sun: SUNNY_SHARE - 0.01, windMph: 30 })).toBe(
      OpenChance.LIKELY_CLOSED,
    )
    expect(night(0.21, { sun: null, windMph: null })).toBe(
      OpenChance.LIKELY_CLOSED,
    )
    // A day's rain too, not only the night's.
    const day = week({ [-1]: { rain: 0.22, ...sunnyWindy } })
    expect(on(openChances(day, TODAY), 0).chance).toBe(OpenChance.LIKELY_OPEN)
    expect(SUNNY_WINDY_WETTING_IN).toBe(0.25)
  })

  it('counts the first dry day after rain one step warmer', () => {
    // A moderate rain needs 2 mild days, or 1 hot: a sunny, windy mild day counts as hot.
    const mild = week({ [-1]: { rain: 0.7 }, 0: sunnyWindy })
    expect(on(openChances(mild, TODAY), 0).chance).toBe(OpenChance.LIKELY_OPEN)
    // A cold one counts as mild: half of it.
    const cold = week({ [-1]: { rain: 0.7 }, 0: { high: 45, ...sunnyWindy } })
    expect(on(openChances(cold, TODAY), 0).chance).toBe(
      OpenChance.LIKELY_CLOSED,
    )
  })

  it('counts later dry days two steps warmer', () => {
    // Heavy rain in a cold spell: 4 days' drying, or 2 when hot.
    const cold = { high: 45 }
    const plain = week({ [-1]: { rain: 1.5, ...cold }, 0: cold, 1: cold })
    // A quarter, then half.
    expect(on(openChances(plain, TODAY), 1).chance).toBe(
      OpenChance.LIKELY_CLOSED,
    )
    // A quarter, then a hot day's half: three quarters, nearly dry.
    const sunny = week({
      [-1]: { rain: 1.5, ...cold },
      0: cold,
      1: { ...cold, ...sunnyWindy },
      2: { ...cold, ...sunnyWindy },
    })
    const chances = openChances(sunny, TODAY)
    expect(on(chances, 1).chance).toBe(OpenChance.UNSURE)
    expect(on(chances, 1).why).toContain('sunny and windy')
    expect(on(chances, 2).chance).toBe(OpenChance.LIKELY_OPEN)
  })
})

// Rain a little each day adds up (user, 2026-12-14).
describe('rain that builds up (D32)', () => {
  const likely = (rain: number) => ({ rain, chance: 70 })

  it("carries a day's rain of 0.1 in or more that didn't close it into the next day", () => {
    const days = week({ 1: likely(0.12), 2: likely(0.12) })
    const chances = openChances(days, TODAY)
    expect(on(chances, 1).chance).toBe(OpenChance.LIKELY_OPEN)
    expect(on(chances, 2).chance).toBe(OpenChance.LIKELY_CLOSED)
    expect(on(chances, 2).why).toContain('0.24 in with the rain just before')
    // Light rain on a mild day: dry the next.
    expect(on(chances, 3).chance).toBe(OpenChance.LIKELY_OPEN)
    expect(ADDS_UP_IN).toBe(0.1)
  })

  it('adds rain that fell to the next, and starts over after a drier day', () => {
    const days = week({
      [-3]: { rain: 0.1 },
      [-2]: { rain: 0.05 },
      [-1]: { rain: 0.1 },
      0: likely(0.1),
    })
    // The 0.05 in day starts it over: 0.1 and 0.1 by today.
    expect(on(openChances(days, TODAY), 0).chance).toBe(
      OpenChance.LIKELY_CLOSED,
    )
    const broken = week({ [-1]: { rain: 0.09 }, 0: likely(0.12) })
    expect(on(openChances(broken, TODAY), 0).chance).toBe(
      OpenChance.LIKELY_OPEN,
    )
  })

  it("doesn't carry forecast rain that isn't likely", () => {
    const days = week({ 1: { rain: 0.12, chance: 40 }, 2: likely(0.12) })
    expect(on(openChances(days, TODAY), 2).chance).toBe(OpenChance.LIKELY_OPEN)
  })
})

describe('the rules in plain words, for the forecast review (user, 2026-12-14)', () => {
  it('says every number from the rules themselves, so it never drifts', () => {
    expect(RULES_IN_WORDS).toContain(`${HOT_F}°F`)
    expect(RULES_IN_WORDS).toContain(`${COLD_F}°F`)
    expect(RULES_IN_WORDS).toContain(
      `${WETTING_IN.hot} in on a hot day, ${WETTING_IN.mild} in on a mild day, ${WETTING_IN.cold} in on a cold day`,
    )
    expect(RULES_IN_WORDS).toContain(`${LIKELY_RAIN_PERCENT}%`)
    expect(RULES_IN_WORDS).toContain(`${FAIR_RAIN_PERCENT}%`)
    expect(RULES_IN_WORDS).toContain(
      'light rain: 1 hot, 1 mild, 2 cold; moderate rain: 1 hot, 2 mild, 3 cold; heavy rain: 2 hot, 3 mild, 4 cold',
    )
    expect(RULES_IN_WORDS).toContain('60% of the way dry')
    expect(RULES_IN_WORDS).toContain(`${SUNNY_WINDY_WETTING_IN} in`)
    expect(RULES_IN_WORDS).toContain(`${SUNNY_SHARE * 100}% of its daylight`)
    expect(RULES_IN_WORDS).toContain(`${WINDY_MPH} mph`)
    expect(RULES_IN_WORDS).toContain(`${ADDS_UP_IN} in or more`)
  })

  it('says what the rules leave out, so a suggestion can add it', () => {
    expect(RULES_IN_WORDS).toMatch(/not humidity/)
  })
})
