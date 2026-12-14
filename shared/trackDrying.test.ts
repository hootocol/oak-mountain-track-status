import { describe, expect, it } from 'vitest'
import {
  COLD_F,
  FAIR_RAIN_PERCENT,
  HOT_F,
  LIKELY_RAIN_PERCENT,
  OpenChance,
  RULES_IN_WORDS,
  SUNNY_HOURS,
  WETTING_IN,
  WETTING_IN_SUNNY_OR_WINDY,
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
  sunHours: null,
  windMph: null,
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

  it('lets a little rain go by, more of it on a hot day', () => {
    expect(
      on(
        openChances(
          week({ [-1]: { rain: 0.25, high: 85 }, 0: { high: 85 } }),
          TODAY,
        ),
        0,
      ).chance,
    ).toBe(OpenChance.LIKELY_OPEN)
    expect(
      on(
        openChances(
          week({ [-1]: { rain: 0.22, high: 45 }, 0: { high: 45 } }),
          TODAY,
        ),
        0,
      ).chance,
    ).toBe(OpenChance.LIKELY_CLOSED)
  })

  it('closes it for rain the night before: 0.3 in hot, 0.25 mild, 0.2 cold (operator, 2026-12-14)', () => {
    const night = (nightRain: number, high: number) =>
      on(openChances(week({ 0: { nightRain, high } }), TODAY), 0)
    expect(night(0.3, 85).chance).toBe(OpenChance.LIKELY_CLOSED)
    expect(night(0.29, 85).chance).toBe(OpenChance.LIKELY_OPEN)
    expect(night(0.25, 65).chance).toBe(OpenChance.LIKELY_CLOSED)
    expect(night(0.24, 65).chance).toBe(OpenChance.LIKELY_OPEN)
    expect(night(0.2, 45).chance).toBe(OpenChance.LIKELY_CLOSED)
    expect(night(0.19, 45).chance).toBe(OpenChance.LIKELY_OPEN)
    expect(night(0.25, 65).why).toContain('0.25 in of rain overnight')
  })

  it("lets Dec 14's 0.21 in overnight on a mild day go by", () => {
    const today = on(
      openChances(week({ 0: { nightRain: 0.21, high: 65 } }), TODAY),
      0,
    )
    expect(today.chance).toBe(OpenChance.LIKELY_OPEN)
  })

  describe('lets more rain go by on a day the forecast shows sunny or windy: 0.35 in hot, 0.3 mild, 0.25 cold (operator, 2026-12-14)', () => {
    const SUNNY = { sunHours: SUNNY_HOURS }
    const WINDY = { windMph: WINDY_MPH }

    it('reads sunny from the hours of sunshine and windy from the top wind', () => {
      expect(SUNNY_HOURS).toBe(6)
      expect(WINDY_MPH).toBe(15)
      expect(WETTING_IN_SUNNY_OR_WINDY).toEqual({
        hot: 0.35,
        mild: 0.3,
        cold: 0.25,
      })
    })

    it('raises the closure for rain the night before', () => {
      const night = (nightRain: number, high: number, sky: Partial<RainDay>) =>
        on(openChances(week({ 0: { nightRain, high, ...sky } }), TODAY), 0)
          .chance
      for (const sky of [SUNNY, WINDY, { ...SUNNY, ...WINDY }]) {
        expect(night(0.35, 85, sky)).toBe(OpenChance.LIKELY_CLOSED)
        expect(night(0.34, 85, sky)).toBe(OpenChance.LIKELY_OPEN)
        expect(night(0.3, 65, sky)).toBe(OpenChance.LIKELY_CLOSED)
        expect(night(0.29, 65, sky)).toBe(OpenChance.LIKELY_OPEN)
        expect(night(0.25, 45, sky)).toBe(OpenChance.LIKELY_CLOSED)
        expect(night(0.24, 45, sky)).toBe(OpenChance.LIKELY_OPEN)
      }
    })

    it("raises it for a day's rain", () => {
      const ahead = (rain: number, sky: Partial<RainDay>) =>
        on(openChances(week({ 1: { rain, chance: 70, ...sky } }), TODAY), 1)
          .chance
      expect(ahead(0.27, {})).toBe(OpenChance.LIKELY_CLOSED)
      expect(ahead(0.27, SUNNY)).toBe(OpenChance.LIKELY_OPEN)
      expect(ahead(0.27, WINDY)).toBe(OpenChance.LIKELY_OPEN)
      expect(ahead(0.3, SUNNY)).toBe(OpenChance.LIKELY_CLOSED)
      // A fair chance of it, too.
      const fair = (rain: number, sky: Partial<RainDay>) =>
        on(openChances(week({ 1: { rain, chance: 40, ...sky } }), TODAY), 1)
          .chance
      expect(fair(0.27, {})).toBe(OpenChance.UNSURE)
      expect(fair(0.27, SUNNY)).toBe(OpenChance.LIKELY_OPEN)
    })

    it('keeps the usual closure when it is neither, or not known', () => {
      const night = (sky: Partial<RainDay>) =>
        on(
          openChances(
            week({ 0: { nightRain: 0.27, high: 65, ...sky } }),
            TODAY,
          ),
          0,
        ).chance
      expect(night({})).toBe(OpenChance.LIKELY_CLOSED)
      expect(night({ sunHours: 5.9, windMph: 14.9 })).toBe(
        OpenChance.LIKELY_CLOSED,
      )
      expect(night({ sunHours: null, windMph: null })).toBe(
        OpenChance.LIKELY_CLOSED,
      )
      expect(night({ sunHours: 6, windMph: null })).toBe(OpenChance.LIKELY_OPEN)
      expect(night({ sunHours: null, windMph: 15 })).toBe(
        OpenChance.LIKELY_OPEN,
      )
    })

    it("uses the day's own sun and wind, not the day before's", () => {
      const days = week({
        [-1]: { sunHours: 9, windMph: 20 },
        0: { nightRain: 0.27 },
      })
      expect(on(openChances(days, TODAY), 0).chance).toBe(
        OpenChance.LIKELY_CLOSED,
      )
    })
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
  })

  it('says the closure on sunny or windy days, and no longer that sun and wind are left out', () => {
    expect(RULES_IN_WORDS).toContain(
      `On a day the forecast shows sunny (${SUNNY_HOURS} hours of sunshine or more) or windy (a top wind of ${WINDY_MPH} mph or more), it closes the track at ${WETTING_IN_SUNNY_OR_WINDY.hot} in on a hot day, ${WETTING_IN_SUNNY_OR_WINDY.mild} in on a mild day, ${WETTING_IN_SUNNY_OR_WINDY.cold} in on a cold day.`,
    )
    expect(RULES_IN_WORDS).not.toMatch(/not sunshine, wind/)
  })
})
