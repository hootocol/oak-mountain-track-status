import { describe, expect, it } from 'vitest'
import {
  CLOSED_IN,
  COLD_F,
  DRAIN_PER_DAY,
  EITHER_WAY_IN,
  EITHER_WAY_IN_SLOW,
  FAIR_RAIN_PERCENT,
  FULL_RAIN_PERCENT,
  HOT_F,
  LIKELY_RAIN_PERCENT,
  MAY_BE_WET_IN_SLOW,
  OpenChance,
  PULL_PER_INCH,
  RULES_IN_WORDS,
  SLOW_DRYING_IN,
  SUNNY_HOURS,
  WETTING_IN,
  WETTING_IN_SLOW,
  WETTING_IN_SUNNY_OR_WINDY,
  WINDY_MPH,
  ChanceCause,
  barelyDries,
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
  evaporation: null,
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

  // As the operator's days of drying had it: heavy rain, 4 cold days.
  it('keeps a cold track closed 2 sunny days after 1.4 in, maybe the 3rd', () => {
    const cold = { high: 35, sunHours: 9, evaporation: 0.063 }
    const days = week({
      [-1]: { rain: 1.4, high: 35 },
      0: cold,
      1: cold,
      2: cold,
      3: cold,
      4: cold,
    })
    const chances = openChances(days, TODAY)
    expect(on(chances, 0).chance).toBe(OpenChance.LIKELY_CLOSED)
    expect(on(chances, 0).why).toContain('1.4 in of rain')
    expect(on(chances, 1).chance).toBe(OpenChance.LIKELY_CLOSED)
    expect(on(chances, 2).chance).toBe(OpenChance.UNSURE)
    expect(on(chances, 3).chance).toBe(OpenChance.LIKELY_OPEN)
  })

  it('dries a moderate rain in a day when hot, and may in one when mild', () => {
    const hot = week({ [-1]: { rain: 0.7, high: 85 }, 0: { high: 85 } })
    expect(on(openChances(hot, TODAY), 0).chance).toBe(OpenChance.LIKELY_OPEN)
    const mild = week({ [-1]: { rain: 0.7 } })
    expect(on(openChances(mild, TODAY), 0).chance).toBe(OpenChance.UNSURE)
    expect(on(openChances(mild, TODAY), 1).chance).toBe(OpenChance.LIKELY_OPEN)
  })

  it('dries each day at its own warmth, without a forecast evaporation', () => {
    // Moderate rain, then a cold day or a hot one.
    const after = (high: number) =>
      on(openChances(week({ [-1]: { rain: 0.8 }, 0: { high } }), TODAY), 0)
        .chance
    expect(after(35)).toBe(OpenChance.LIKELY_CLOSED)
    expect(after(85)).toBe(OpenChance.LIKELY_OPEN)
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
        openChances(week({ 1: { rain: 0.25, chance: 70, high: 85 } }), TODAY),
        1,
      ).chance,
    ).toBe(OpenChance.LIKELY_OPEN)
    expect(
      on(
        openChances(week({ 1: { rain: 0.22, chance: 70, high: 35 } }), TODAY),
        1,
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
    expect(night(0.2, 35).chance).toBe(OpenChance.LIKELY_CLOSED)
    expect(night(0.19, 35).chance).toBe(OpenChance.LIKELY_OPEN)
    expect(night(0.25, 65).why).toContain('0.25 in of rain overnight')
  })

  // Cold was under 50°F (user, 2026-12-22: "40° and under").
  it('counts a day above 40 as mild, and 40 and under as cold', () => {
    const night = (high: number) =>
      on(openChances(week({ 0: { nightRain: 0.22, high } }), TODAY), 0)
    expect(night(45).chance).toBe(OpenChance.LIKELY_OPEN)
    expect(night(40.1).chance).toBe(OpenChance.LIKELY_OPEN)
    expect(night(40).chance).toBe(OpenChance.LIKELY_CLOSED)
    expect(night(40).why).toContain('on a cold day')
    expect(COLD_F).toBe(40)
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
        expect(night(0.25, 35, sky)).toBe(OpenChance.LIKELY_CLOSED)
        expect(night(0.24, 35, sky)).toBe(OpenChance.LIKELY_OPEN)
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

  // Jan 2, 2027: a shower about 6 to 7 AM, 0.21 in counted, soaked the
  // ground on a gray, still, humid day, and the site said likely open.
  describe('lets less rain close a day that will barely dry: 0.25 in hot, 0.2 mild, 0.15 cold (user, 2027-01-02)', () => {
    const SLOW = { evaporation: SLOW_DRYING_IN }

    it('is a day whose forecast evaporation is 0.03 in or less', () => {
      expect(SLOW_DRYING_IN).toBe(0.03)
      expect(WETTING_IN_SLOW).toEqual({ hot: 0.25, mild: 0.2, cold: 0.15 })
      expect(barelyDries(day(0, SLOW))).toBe(true)
      expect(barelyDries(day(0, { evaporation: 0.031 }))).toBe(false)
      expect(barelyDries(day(0, { evaporation: null }))).toBe(false)
      // Sunny or windy, the operator's rule, wins.
      expect(barelyDries(day(0, { ...SLOW, sunHours: SUNNY_HOURS }))).toBe(
        false,
      )
      expect(barelyDries(day(0, { ...SLOW, windMph: WINDY_MPH }))).toBe(false)
    })

    it('closes it for less rain the night before', () => {
      const night = (nightRain: number, high: number, sky: Partial<RainDay>) =>
        on(openChances(week({ 0: { nightRain, high, ...sky } }), TODAY), 0)
      expect(night(0.25, 85, SLOW).chance).toBe(OpenChance.LIKELY_CLOSED)
      expect(night(0.24, 85, SLOW).chance).toBe(OpenChance.LIKELY_OPEN)
      expect(night(0.2, 65, SLOW).chance).toBe(OpenChance.LIKELY_CLOSED)
      expect(night(0.19, 65, SLOW).chance).toBe(OpenChance.LIKELY_OPEN)
      expect(night(0.15, 35, SLOW).chance).toBe(OpenChance.LIKELY_CLOSED)
      expect(night(0.14, 35, SLOW).chance).toBe(OpenChance.LIKELY_OPEN)
      expect(night(0.2, 65, SLOW).why).toBe(
        "0.2 in of rain overnight, on a mild day that will barely dry: that's enough to wet the track.",
      )
      // A day that dries at all keeps the usual amount.
      expect(night(0.2, 65, { evaporation: 0.031 }).chance).toBe(
        OpenChance.LIKELY_OPEN,
      )
    })

    // Jan 2: 0.17 in by 11 AM, a gray, still day, and the track was wet
    // (user, 2027-01-02).
    it('says it could go either way from 0.1 in fallen', () => {
      expect(MAY_BE_WET_IN_SLOW).toBe(0.1)
      const todays = (over: Partial<RainDay>) =>
        on(openChances(week({ 0: { ...SLOW, chance: 7, ...over } }), TODAY), 0)
      expect(todays({ rain: 0.17, fell: 0.17 })).toMatchObject({
        chance: OpenChance.UNSURE,
        why: '0.17 in of rain has fallen today, on a mild day that will barely dry: it may be wet.',
        cause: ChanceCause.RAIN,
        brief: '0.17 in of rain today',
      })
      expect(todays({ rain: 0.1, fell: 0.1 }).chance).toBe(OpenChance.UNSURE)
      expect(todays({ rain: 0.09, fell: 0.09 }).chance).toBe(
        OpenChance.LIKELY_OPEN,
      )
      // Last night's, measured, has fallen too.
      expect(todays({ rain: 0.12, nightRain: 0.12, fell: 0.12 })).toMatchObject(
        {
          chance: OpenChance.UNSURE,
          why: '0.12 in of rain overnight, on a mild day that will barely dry: it may be wet.',
          brief: '0.12 in of rain overnight',
        },
      )
      expect(todays({ rain: 0.09, nightRain: 0.09, fell: 0.09 }).chance).toBe(
        OpenChance.LIKELY_OPEN,
      )
      // Only what was measured: last night's forecast, at 3 AM or with the
      // stations down, is only as likely as its chance (review, 2027-01-02).
      expect(todays({ rain: 0.12, nightRain: 0.12 }).chance).toBe(
        OpenChance.LIKELY_OPEN,
      )
      expect(todays({ rain: 0.12, nightRain: 0.12, fell: 0.02 }).chance).toBe(
        OpenChance.LIKELY_OPEN,
      )
      // Rain in the track from before still says worse.
      expect(
        on(
          openChances(
            week({ [-1]: { rain: 1 }, 0: { ...SLOW, rain: 0.12, fell: 0.12 } }),
            TODAY,
          ),
          0,
        ).chance,
      ).toBe(OpenChance.LIKELY_CLOSED)
      // More rain to come still closes it.
      expect(
        todays({ rain: 0.6, nightRain: 0.12, fell: 0.12, chance: 80 }).chance,
      ).toBe(OpenChance.LIKELY_CLOSED)
      // A day that dries at all keeps the usual.
      expect(
        todays({ rain: 0.17, fell: 0.17, evaporation: 0.031 }).chance,
      ).toBe(OpenChance.LIKELY_OPEN)
    })

    it("closes this morning's 0.21 in, as Dec 14's still goes by", () => {
      const jan2 = { nightRain: 0.21, rain: 0.216, high: 60, chance: 40 }
      const today = (sky: Partial<RainDay>) =>
        on(openChances(week({ 0: { ...jan2, ...sky } }), TODAY), 0)
      expect(
        today({ evaporation: 0.021, sunHours: 0, windMph: 4 }).chance,
      ).toBe(OpenChance.LIKELY_CLOSED)
      // Dec 14: about 4 hours of sun, a 13 mph wind, 0.046 in of drying.
      expect(
        today({ evaporation: 0.046, sunHours: 4, windMph: 13 }).chance,
      ).toBe(OpenChance.LIKELY_OPEN)
    })

    it("closes it for less of a day's own likely rain, and a fair chance of less", () => {
      const ahead = (rain: number, chance: number) =>
        on(openChances(week({ 1: { rain, chance, ...SLOW } }), TODAY), 1).chance
      expect(ahead(0.2, 70)).toBe(OpenChance.LIKELY_CLOSED)
      expect(ahead(0.19, 70)).toBe(OpenChance.LIKELY_OPEN)
      expect(ahead(0.2, 40)).toBe(OpenChance.UNSURE)
    })

    it('says it could go either way with less water in the track (user, 2027-01-02)', () => {
      expect(EITHER_WAY_IN_SLOW).toBe(0.2)
      // Yesterday's 0.35 in, with today gray: about 0.28 in still in it.
      const after = (sky: Partial<RainDay>) =>
        on(openChances(week({ [-1]: { rain: 0.35 }, 0: sky }), TODAY), 0)
      expect(after(SLOW)).toMatchObject({
        chance: OpenChance.UNSURE,
        cause: ChanceCause.WET,
        brief: 'wet from 0.35 in of rain',
      })
      // A day that dries at all keeps the usual level.
      expect(after({ evaporation: 0.031 }).chance).toBe(OpenChance.LIKELY_OPEN)
      // It keeps a track could go either way longer, never brings it back:
      // a sunny day that reads likely open, then a gray one, no more rain.
      const sunnyThenGray = openChances(
        week({
          [-1]: { rain: 0.42 },
          0: { sunHours: 9, evaporation: 0.08 },
          1: SLOW,
        }),
        TODAY,
      )
      expect(on(sunnyThenGray, 0).chance).toBe(OpenChance.LIKELY_OPEN)
      expect(on(sunnyThenGray, 1).chance).toBe(OpenChance.LIKELY_OPEN)
      // Yesterday sunny, today gray: the same.
      expect(
        on(
          openChances(
            week({
              [-2]: { rain: 0.42 },
              [-1]: { sunHours: 9, evaporation: 0.08 },
              0: SLOW,
            }),
            TODAY,
          ),
          0,
        ).chance,
      ).toBe(OpenChance.LIKELY_OPEN)
      // Unless the gray day's own rain leaves more water in the track than
      // the day before, too little alone to wet it; a trace, or a slight
      // chance of some, doesn't.
      const grayGets = (rain: number, chance: number) =>
        on(
          openChances(
            week({
              [-1]: { rain: 0.42 },
              0: { sunHours: 9, evaporation: 0.08 },
              1: { ...SLOW, rain, chance },
            }),
            TODAY,
          ),
          1,
        ).chance
      expect(grayGets(0.07, 70)).toBe(OpenChance.UNSURE)
      expect(grayGets(0.01, 70)).toBe(OpenChance.LIKELY_OPEN)
      expect(grayGets(0.1, 5)).toBe(OpenChance.LIKELY_OPEN)
      // Nor the day before's own slight chance, counted on the gray day.
      const slightBefore = openChances(
        week({
          [-1]: { rain: 0.42 },
          0: { sunHours: 9, evaporation: 0.08, rain: 0.2, chance: 20 },
          1: SLOW,
        }),
        TODAY,
      )
      expect(on(slightBefore, 0).chance).toBe(OpenChance.LIKELY_OPEN)
      expect(on(slightBefore, 1).chance).toBe(OpenChance.LIKELY_OPEN)
      // Held by a day before that read likely closed, yesterday or ahead
      // alike: 0.26 in on a cold day closes it, under the usual either-way
      // level, and a gray day after keeps about 0.21 in.
      const cold = { high: 35 }
      const yesterdayCold = on(
        openChances(
          week({ [-1]: { ...cold, rain: 0.26, nightRain: 0.26 }, 0: SLOW }),
          TODAY,
        ),
        0,
      )
      const todayCold = openChances(
        week({ 0: { ...cold, rain: 0.26, nightRain: 0.26 }, 1: SLOW }),
        TODAY,
      )
      expect(on(todayCold, 0).chance).toBe(OpenChance.LIKELY_CLOSED)
      expect(on(todayCold, 1).chance).toBe(OpenChance.UNSURE)
      expect(yesterdayCold.chance).toBe(OpenChance.UNSURE)
      // Two gray days after the rain: held both.
      const twoGray = openChances(
        week({ [-1]: { rain: 0.35 }, 0: SLOW, 1: SLOW }),
        TODAY,
      )
      expect(on(twoGray, 1).chance).toBe(OpenChance.UNSURE)
      expect(after({ ...SLOW, windMph: WINDY_MPH }).chance).toBe(
        OpenChance.LIKELY_OPEN,
      )
      // And less likely rain before, too: today's 0.45 in at 40%.
      const tomorrow = (sky: Partial<RainDay>) =>
        on(
          openChances(week({ 0: { rain: 0.45, chance: 40 }, 1: sky }), TODAY),
          1,
        )
      expect(tomorrow(SLOW)).toMatchObject({
        chance: OpenChance.UNSURE,
        cause: ChanceCause.WET,
      })
      expect(tomorrow({ evaporation: 0.05 }).chance).toBe(
        OpenChance.LIKELY_OPEN,
      )
      // Kept from a day it couldn't go either way: 0.35 in at 40% is about
      // 0.28 in, under the usual level, and about 0.22 in after a gray day.
      expect(
        on(
          openChances(week({ 0: { rain: 0.35, chance: 40 }, 1: SLOW }), TODAY),
          1,
        ).chance,
      ).toBe(OpenChance.UNSURE)
    })

    it('lets sunny or windy win, as the operator set it', () => {
      const night = on(
        openChances(
          week({ 0: { nightRain: 0.27, windMph: WINDY_MPH, ...SLOW } }),
          TODAY,
        ),
        0,
      )
      expect(night.chance).toBe(OpenChance.LIKELY_OPEN)
      const closed = on(
        openChances(
          week({ 0: { nightRain: 0.3, windMph: WINDY_MPH, ...SLOW } }),
          TODAY,
        ),
        0,
      )
      expect(closed.chance).toBe(OpenChance.LIKELY_CLOSED)
      expect(closed.why).toBe(
        "0.3 in of rain overnight, on a mild day: that's enough to wet the track.",
      )
    })
  })

  it('says how little rain a day has of its own, not that the track has dried out (user, 2027-01-02)', () => {
    const today = on(
      openChances(
        week({ 0: { nightRain: 0.1, rain: 0.1, chance: 20 } }),
        TODAY,
      ),
      0,
    )
    expect(today.chance).toBe(OpenChance.LIKELY_OPEN)
    expect(today.why).toBe(
      'Only 0.1 in of rain overnight: not enough to wet the track.',
    )
    // Overnight, too, at a chance that could go either way for the day.
    const fairToday = on(
      openChances(
        week({ 0: { nightRain: 0.1, rain: 0.1, chance: 45 } }),
        TODAY,
      ),
      0,
    )
    expect(fairToday.why).toBe(
      'Only 0.1 in of rain overnight: not enough to wet the track.',
    )
    // A day's own rain at a chance short of likely, said with its chance.
    const fair = on(
      openChances(week({ 1: { rain: 0.2, chance: 45 } }), TODAY),
      1,
    )
    expect(fair.chance).toBe(OpenChance.LIKELY_OPEN)
    expect(fair.why).toBe(
      'Only 0.2 in of rain is forecast, at a 45% chance: not enough to wet the track.',
    )
    const fairOfToday = on(
      openChances(week({ 0: { rain: 0.1, chance: 55 } }), TODAY),
      0,
    )
    expect(fairOfToday.why).toBe(
      'Only 0.1 in of rain today, at a 55% chance: not enough to wet the track.',
    )
    // Said from 0.01 in at a 30% chance; no rain, or a slighter chance,
    // keeps the usual words.
    const ofTomorrow = (rain: number, chance: number) =>
      on(openChances(week({ 1: { rain, chance } }), TODAY), 1).why
    expect(ofTomorrow(0.01, 30)).toBe(
      'Only 0.01 in of rain is forecast, at a 30% chance: not enough to wet the track.',
    )
    const none = 'No rain to speak of, from the weather the site has.'
    expect(ofTomorrow(0.1, 29)).toBe(none)
    for (const [rain, chance] of [
      [0, 45],
      [0.009, 45],
    ])
      expect(ofTomorrow(rain, chance)).toBe(
        'The track should have dried out, from the weather the site has.',
      )
    const tomorrow = on(
      openChances(week({ 1: { rain: 0.1, chance: 70 } }), TODAY),
      1,
    )
    expect(tomorrow.why).toBe(
      'Only 0.1 in of rain is forecast: not enough to wet the track.',
    )
    // Today's likely rain, not only last night's.
    const likelyToday = on(
      openChances(week({ 0: { rain: 0.1, chance: 70 } }), TODAY),
      0,
    )
    expect(likelyToday.why).toBe(
      'Only 0.1 in of rain today: not enough to wet the track.',
    )
    // Rain days back still dried out.
    const later = on(openChances(week({ [-1]: { rain: 0.4 } }), TODAY), 0)
    expect(later.why).toBe(
      'The track should have dried out, from the weather the site has.',
    )
  })

  describe("says why in a few words, for the noon heads-up's alert (user, 2027-01-02)", () => {
    const at = (changes: Record<number, Partial<RainDay>>, n: number) =>
      on(openChances(week(changes), TODAY), n)

    it("says a day's own rain and its chance", () => {
      expect(at({ 1: { rain: 0.4, chance: 70 } }, 1)).toMatchObject({
        cause: ChanceCause.RAIN,
        brief: 'a 70% chance of rain',
      })
      expect(at({ 1: { rain: 0.4, chance: 40 } }, 1)).toMatchObject({
        chance: OpenChance.UNSURE,
        cause: ChanceCause.RAIN,
        brief: 'a 40% chance of rain',
      })
      expect(at({ 1: { rain: 0.4, chance: null } }, 1).brief).toBe(
        'rain forecast',
      )
    })

    it('says rain overnight, forecast or fallen', () => {
      expect(at({ 1: { nightRain: 0.3, chance: 80 } }, 1)).toMatchObject({
        cause: ChanceCause.RAIN,
        brief: 'an 80% chance of rain overnight',
      })
      expect(at({ 1: { nightRain: 0.3, chance: 45 } }, 1)).toMatchObject({
        chance: OpenChance.UNSURE,
        cause: ChanceCause.RAIN,
        brief: 'a 45% chance of rain overnight',
      })
      expect(at({ 0: { nightRain: 0.3 } }, 0)).toMatchObject({
        cause: ChanceCause.RAIN,
        brief: '0.3 in of rain overnight',
      })
    })

    it('says the track is still wet from rain before', () => {
      expect(at({ [-1]: { rain: 0.7 } }, 0)).toMatchObject({
        chance: OpenChance.UNSURE,
        cause: ChanceCause.WET,
        brief: 'wet from 0.7 in of rain',
      })
      // Less likely rain before, which alone can't close it.
      expect(at({ 0: { rain: 0.9, chance: 45 } }, 1)).toMatchObject({
        chance: OpenChance.UNSURE,
        cause: ChanceCause.WET,
        brief: 'maybe wet from rain before',
      })
    })

    it('says rain not known, and nothing to say when likely open', () => {
      expect(at({ [-2]: { rain: null } }, 0)).toMatchObject({
        chance: OpenChance.UNSURE,
        cause: ChanceCause.UNKNOWN,
      })
      expect(at({}, 0)).toMatchObject({
        chance: OpenChance.LIKELY_OPEN,
        cause: ChanceCause.DRY,
      })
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

  it('adds more rain to what is left of the last, and says the total', () => {
    const twice = openChances(
      week({ [-2]: { rain: 0.6 }, [-1]: { rain: 0.6 } }),
      TODAY,
    )
    expect(on(twice, 0)).toMatchObject({ chance: OpenChance.LIKELY_CLOSED })
    expect(on(twice, 0).why).toContain('1.2 in of rain')
    // Once, it may have dried by today.
    expect(
      on(openChances(week({ [-1]: { rain: 0.6 } }), TODAY), 0).chance,
    ).toBe(OpenChance.UNSURE)
  })

  it("won't call it open when recent rain isn't known", () => {
    const unknown = week({ [-1]: { rain: null, high: null } })
    const today = on(openChances(unknown, TODAY), 0)
    expect(today.chance).toBe(OpenChance.UNSURE)
    expect(today.why).toContain("isn't known")
    // The meter can hold heavy rain on cold days most of a week.
    const sixDays = week({ [-6]: { rain: null } })
    expect(on(openChances(sixDays, TODAY), 0).chance).toBe(OpenChance.UNSURE)
    const aWeek = week({ [-7]: { rain: null } })
    expect(on(openChances(aWeek, TODAY), 0).chance).toBe(OpenChance.LIKELY_OPEN)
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

// The track as a meter of water: rain fills it, each day drains it by how
// much water the day takes up, and old rain counts for less as it ages
// (user, 2026-12-18: "consider rain amounts from the previous 5 days with
// reduced impact factor as the rain/weather ages").
describe('a meter of the water in the track (user, 2026-12-18)', () => {
  const SUNNY_COLD = { high: 35, sunHours: 9, evaporation: 0.063 }
  const SUNNY_MILD = { high: 65, sunHours: 9, evaporation: 0.11 }

  it("counts a 55% chance of rain in full, so it isn't ignored", () => {
    const soaked = {
      1: { rain: 1, chance: 90, high: 35 },
      2: SUNNY_COLD,
      3: SUNNY_COLD,
      4: SUNNY_COLD,
      5: SUNNY_COLD,
    }
    const without = openChances(week(soaked), TODAY)
    const withMore = openChances(
      week({ ...soaked, 2: { ...SUNNY_COLD, rain: 0.6, chance: 55 } }),
      TODAY,
    )
    expect(on(without, 5).chance).toBe(OpenChance.LIKELY_OPEN)
    expect(on(withMore, 5).chance).not.toBe(OpenChance.LIKELY_OPEN)
  })

  // The amount is already a blend of the models: taking only part of it for
  // a likely chance would count the doubt twice.
  it('counts rain more likely than not in full, and less likely rain by its chance', () => {
    const rainAt = (chance: number) =>
      openChances(
        week({
          1: { rain: 1.2, chance, high: 35 },
          2: { high: 35 },
          3: { high: 35 },
        }),
        TODAY,
      )
        // The rain's own day says its chance; the days after count it.
        .filter((c) => c.date > day(1).date)
        .map((c) => c.chance)
    expect(rainAt(FULL_RAIN_PERCENT)).toEqual(rainAt(100))
    expect(rainAt(FULL_RAIN_PERCENT / 2)).not.toEqual(rainAt(FULL_RAIN_PERCENT))
  })

  it("doesn't say a slight chance of rain as rain by that day", () => {
    const today = on(
      openChances(
        week({ [-1]: { rain: 1 }, 0: { rain: 0.3, chance: 8 } }),
        TODAY,
      ),
      0,
    )
    expect(today.why).toContain('1 in of rain by')
    expect(today.why).not.toContain('1.3 in')
  })

  it('takes longer to dry the more it rains, past an inch too', () => {
    const after = (rain: number) =>
      on(
        openChances(
          week({ [-1]: { rain }, 0: SUNNY_MILD, 1: SUNNY_MILD, 2: SUNNY_MILD }),
          TODAY,
        ),
        2,
      ).chance
    expect(after(1.2)).toBe(OpenChance.LIKELY_OPEN)
    expect(after(2.5)).toBe(OpenChance.UNSURE)
  })

  it('dries faster on a day that takes up more water: its sun, wind and warmth', () => {
    const after = (evaporation: number) =>
      on(
        openChances(
          week({ [-1]: { rain: 0.8 }, 0: { evaporation }, 1: { evaporation } }),
          TODAY,
        ),
        1,
      ).chance
    expect(after(0.2)).toBe(OpenChance.LIKELY_OPEN)
    expect(after(0.03)).toBe(OpenChance.LIKELY_CLOSED)
  })

  it('still counts rain from days back, for less as it ages', () => {
    const lastNight = { [-1]: { rain: 0.3 } }
    expect(on(openChances(week(lastNight), TODAY), 0).chance).toBe(
      OpenChance.LIKELY_OPEN,
    )
    const earlier = on(
      openChances(week({ ...lastNight, [-3]: { rain: 1 } }), TODAY),
      0,
    )
    expect(earlier.chance).toBe(OpenChance.UNSURE)
    expect(earlier.why).toContain('1.3 in of rain')
  })

  // Review, 2026-12-18: a slight chance filled the meter and closed a day,
  // "0 in of rain by" it.
  // Second review, 2026-12-18: rain under an even chance filled the meter
  // but could never change a day, until a sprinkle on top closed it.
  it('lets less likely rain make a day could go either way, never closed, and says its chance', () => {
    const after = week({ 1: { rain: 1, chance: 45 } })
    const dayAfter = on(openChances(after, TODAY), 2)
    expect(dayAfter.chance).toBe(OpenChance.UNSURE)
    expect(dayAfter.why).toContain('45% chance')
    const sprinkled = week({
      1: { rain: 1, chance: 45 },
      2: { rain: 0.02, chance: 70 },
    })
    expect(on(openChances(sprinkled, TODAY), 2).chance).toBe(OpenChance.UNSURE)
  })

  it('names the rain that holds most of the water, and says an 8% chance', () => {
    const days = week({
      [-1]: { rain: 1 },
      0: { rain: 0.29, chance: 8 },
    })
    const tomorrow = on(openChances(days, TODAY), 1)
    expect(tomorrow.why).toContain('1 in of rain by')
    const slight = on(
      openChances(week({ 1: { rain: 2, chance: 18 } }), TODAY),
      2,
    )
    expect(slight.why).toContain('an 18% chance')
  })

  it("doesn't let a slight chance of rain close a day", () => {
    const tomorrow = on(
      openChances(week({ 1: { rain: 0.8, chance: 25 } }), TODAY),
      1,
    )
    expect(tomorrow.chance).toBe(OpenChance.LIKELY_OPEN)
    expect(tomorrow.why).not.toContain('0 in')
  })

  it("says a day's own rain at a fair chance could go either way, and counts it after", () => {
    const days = week({ 1: { rain: 0.61, chance: 55 } })
    const chances = openChances(days, TODAY)
    expect(on(chances, 1).chance).toBe(OpenChance.UNSURE)
    expect(on(chances, 1).why).toContain('55% chance')
    expect(on(chances, 2).chance).not.toBe(OpenChance.LIKELY_OPEN)
  })

  // Gray days too: "If a sunny day is followed by a grey day with no extra
  // rain... the forecast should not read worse" (user, 2027-01-02).
  it("only gets better as it dries, whatever each day's sun and warmth", () => {
    const days = week({
      [-1]: { rain: 0.45, sunHours: 9 },
      0: { sunHours: 9, evaporation: 0.03 },
      1: { sunHours: 9, evaporation: 0.03 },
      2: { high: 35, evaporation: 0.01 },
      3: { high: 35, evaporation: 0.01 },
    })
    const rank = { likely_open: 0, unsure: 1, likely_closed: 2 }
    const ranks = [0, 1, 2, 3].map(
      (n) => rank[on(openChances(days, TODAY), n).chance],
    )
    expect(ranks).toEqual([...ranks].sort((a, b) => b - a))
    expect(
      [0, 1, 2, 3].some((n) =>
        on(openChances(days, TODAY), n).why.includes('0 in'),
      ),
    ).toBe(false)
  })

  // A shower no forecast saw, after 8 AM (user, 2027-01-02).
  describe('counts the rain measured nearby today as fallen', () => {
    const SLOW = { evaporation: SLOW_DRYING_IN }
    const todays = (over: Partial<RainDay>) =>
      on(openChances(week({ 0: over }), TODAY), 0)

    it('closes the track for enough of it, whatever the chance was', () => {
      const shower = { rain: 0.21, fell: 0.21, chance: 7, ...SLOW }
      expect(todays(shower)).toMatchObject({
        chance: OpenChance.LIKELY_CLOSED,
        why: "0.21 in of rain has fallen today, on a mild day that will barely dry: that's enough to wet the track.",
        cause: ChanceCause.RAIN,
        brief: '0.21 in of rain today',
      })
      // Just enough is enough.
      expect(todays({ ...shower, rain: 0.2, fell: 0.2 }).chance).toBe(
        OpenChance.LIKELY_CLOSED,
      )
      // Forecast, not measured, it's only as likely as its chance.
      expect(todays({ rain: 0.21, chance: 7, ...SLOW }).chance).toBe(
        OpenChance.LIKELY_OPEN,
      )
      // And only today's has fallen.
      expect(on(openChances(week({ 1: shower }), TODAY), 1).chance).toBe(
        OpenChance.LIKELY_OPEN,
      )
    })

    it('says too little of it as rain so far today', () => {
      expect(todays({ rain: 0.1, fell: 0.1, chance: 7 }).why).toBe(
        'Only 0.1 in of rain so far today: not enough to wet the track.',
      )
      // Last night's alone is still said as overnight.
      expect(
        todays({ rain: 0.1, nightRain: 0.1, fell: 0.1, chance: 7 }).why,
      ).toBe('Only 0.1 in of rain overnight: not enough to wet the track.')
    })

    it('counts it for the days after', () => {
      expect(
        on(
          openChances(week({ 0: { rain: 0.6, fell: 0.6, chance: 10 } }), TODAY),
          1,
        ).chance,
      ).not.toBe(OpenChance.LIKELY_OPEN)
    })
  })

  it("counts the rain that's already fallen today in full, whatever its chance was", () => {
    const fell = week({ 0: { nightRain: 0.6, rain: 0.6, chance: 20 } })
    expect(on(openChances(fell, TODAY), 1).chance).not.toBe(
      OpenChance.LIKELY_OPEN,
    )
  })

  // The week of Dec 22, 2026, as forecast on Dec 18: about 2.4 in Tuesday
  // to Thursday, then clear and about 50°F. "I would expect 3-4 days of
  // clear weather" (user, 2026-12-18).
  it('is closed 3 clear days after the soaking forecast for Christmas week, and maybe the 4th', () => {
    const forecast: Record<number, Partial<RainDay>> = {
      1: {
        rain: 0.253,
        chance: 61,
        high: 59.3,
        sunHours: 0.5,
        windMph: 14.8,
        evaporation: 0.038,
      },
      2: {
        rain: 1.538,
        chance: 89,
        nightRain: 0.81,
        high: 66.3,
        sunHours: 3.3,
        windMph: 13,
        evaporation: 0.046,
      },
      3: {
        rain: 0.612,
        chance: 55,
        nightRain: 0.58,
        high: 62.8,
        sunHours: 4.3,
        windMph: 11,
        evaporation: 0.037,
      },
      4: { high: 48, sunHours: 9.2, windMph: 9, evaporation: 0.074 },
      5: { high: 49.5, sunHours: 9.2, windMph: 8, evaporation: 0.073 },
      6: { high: 51.5, sunHours: 9.2, windMph: 10, evaporation: 0.069 },
      7: { high: 55.3, sunHours: 9.2, windMph: 6, evaporation: 0.068 },
      8: { high: 55, sunHours: 9.2, windMph: 6, evaporation: 0.068 },
    }
    const days = Array.from({ length: 16 }, (_, i) =>
      day(i - 7, forecast[i - 7]),
    )
    const chances = openChances(days, TODAY)
    // Closed 3 clear days, could go either way on the 4th, open on the 5th.
    expect([4, 5, 6, 7, 8].map((n) => on(chances, n).chance)).toEqual([
      OpenChance.LIKELY_CLOSED,
      OpenChance.LIKELY_CLOSED,
      OpenChance.LIKELY_CLOSED,
      OpenChance.UNSURE,
      OpenChance.LIKELY_OPEN,
    ])
  })
})

describe('the rules in plain words, for the forecast review (user, 2026-12-14)', () => {
  // Moto explains the forecast from these words (user, 2026-12-18), so
  // they say every rule the code runs, in the order it runs them.
  it('says the overnight rule, the order of the checks and where the rain comes from', () => {
    expect(RULES_IN_WORDS).toContain('from 7 PM the night before to 8 AM')
    expect(RULES_IN_WORDS).toContain(
      `a night ahead closes it only at a ${LIKELY_RAIN_PERCENT}% chance or more`,
    )
    expect(RULES_IN_WORDS).toContain('in this order')
    // How much a typical day keeps, in plain words (second review).
    expect(RULES_IN_WORDS).toMatch(/a typical cold day keeps about \d+%/)
    expect(RULES_IN_WORDS).toContain(
      `alone it can make a day only could go either way`,
    )
    expect(RULES_IN_WORDS).toContain(
      'Today, its overnight rain and the rain measured nearby so far count as fallen',
    )
    expect(RULES_IN_WORDS).toContain(
      "measured at the Weather Service's stations at the Alabaster and Birmingham airports",
    )
  })

  it('says every number from the rules themselves, so it never drifts', () => {
    expect(RULES_IN_WORDS).toContain(`${HOT_F}°F`)
    expect(RULES_IN_WORDS).toContain(`cold at ${COLD_F}°F or under`)
    // Hours ahead are the newest forecast's (user, 2026-12-22).
    expect(RULES_IN_WORDS).toContain('the newest forecast for hours ahead')
    // From the National Blend of Models alone (user, 2027-01-01).
    expect(RULES_IN_WORDS).toContain(
      "the National Weather Service's National Blend of Models",
    )
    expect(RULES_IN_WORDS).not.toContain('average of')
    expect(RULES_IN_WORDS).toContain(
      `${WETTING_IN.hot} in on a hot day, ${WETTING_IN.mild} in on a mild day, ${WETTING_IN.cold} in on a cold day`,
    )
    expect(RULES_IN_WORDS).toContain(`${LIKELY_RAIN_PERCENT}%`)
    expect(RULES_IN_WORDS).toContain(`${FAIR_RAIN_PERCENT}%`)
    // The meter's own numbers (user, 2026-12-18).
    expect(RULES_IN_WORDS).toContain(`${DRAIN_PER_DAY} + ${PULL_PER_INCH}`)
    expect(RULES_IN_WORDS).toContain(
      `likely closed while the meter holds ${CLOSED_IN} in or more, could go either way from ${EITHER_WAY_IN} in (${EITHER_WAY_IN_SLOW} in on a day that will barely dry and follows a day that wasn't likely open, or has more water in it than that day (its forecast rain under a ${LIKELY_RAIN_PERCENT}% chance too), so it never reads worse as it dries)`,
    )
    expect(RULES_IN_WORDS).toContain('evaporation')
    expect(RULES_IN_WORDS).not.toContain('of the way dry')
  })

  it('says the closure on sunny or windy days, and no longer that sun and wind are left out', () => {
    expect(RULES_IN_WORDS).toContain(
      `On a day the forecast shows sunny (${SUNNY_HOURS} hours of sunshine or more) or windy (a top wind of ${WINDY_MPH} mph or more), it closes the track at ${WETTING_IN_SUNNY_OR_WINDY.hot} in on a hot day, ${WETTING_IN_SUNNY_OR_WINDY.mild} in on a mild day, ${WETTING_IN_SUNNY_OR_WINDY.cold} in on a cold day.`,
    )
    expect(RULES_IN_WORDS).not.toMatch(/not sunshine, wind/)
  })

  it('says the closure on a day that will barely dry (user, 2027-01-02)', () => {
    expect(RULES_IN_WORDS).toContain(
      `On a day that will barely dry (the forecast's evaporation ${SLOW_DRYING_IN} in or less: gray, still and humid) and isn't sunny or windy, it closes the track at ${WETTING_IN_SLOW.hot} in on a hot day, ${WETTING_IN_SLOW.mild} in on a mild day, ${WETTING_IN_SLOW.cold} in on a cold day, and today could go either way from ${MAY_BE_WET_IN_SLOW} in measured near the track since 7 PM the night before.`,
    )
    expect(RULES_IN_WORDS).toContain(
      `Each day is judged in this order, the first that applies deciding: rain measured today enough to close the track; overnight rain;`,
    )
    expect(RULES_IN_WORDS).toContain(
      `the meter; on a day that will barely dry, ${MAY_BE_WET_IN_SLOW} in or more of rain measured since 7 PM the night before (could go either way); a ${FAIR_RAIN_PERCENT}% chance`,
    )
  })
})
