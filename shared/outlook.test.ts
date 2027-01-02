import { describe, expect, it } from 'vitest'
import { ChanceCause, OpenChance, type DayChance } from './trackDrying'
import {
  OUTLOOK_DAYS,
  OutlookKind,
  PlannedForecast,
  isPlannedForecast,
  outlookDays,
  outlookDates,
} from './outlook'

const TODAY = '2026-12-13'
const chance = (date: string, c: OpenChance): DayChance => ({
  date,
  chance: c,
  why: 'Because.',
  cause: ChanceCause.DRY,
  brief: 'because',
})

describe('the 7-day track forecast (user, 2026-12-13)', () => {
  it('covers the 7 days after today: today is the real status', () => {
    expect(OUTLOOK_DAYS).toBe(7)
    expect(outlookDates(TODAY)).toEqual([
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
    ])
  })

  it('takes each day from the weather, unless the operator set it', () => {
    const days = outlookDays(
      TODAY,
      [
        chance(TODAY, OpenChance.LIKELY_CLOSED),
        chance('2026-12-14', OpenChance.LIKELY_OPEN),
        chance('2026-12-15', OpenChance.UNSURE),
        chance('2026-12-16', OpenChance.LIKELY_CLOSED),
        chance('2026-12-17', OpenChance.LIKELY_OPEN),
        chance('2026-12-18', OpenChance.LIKELY_CLOSED),
      ],
      [
        { date: '2026-12-17', forecast: PlannedForecast.WORK },
        { date: '2026-12-18', forecast: PlannedForecast.OPEN },
        { date: '2026-12-20', forecast: PlannedForecast.WET },
        // Outside the 7 days: not shown.
        { date: TODAY, forecast: PlannedForecast.WORK },
      ],
    )
    expect(days).toEqual([
      { date: '2026-12-14', kind: OutlookKind.OPEN, isSet: false },
      { date: '2026-12-15', kind: OutlookKind.UNSURE, isSet: false },
      { date: '2026-12-16', kind: OutlookKind.WET, isSet: false },
      { date: '2026-12-17', kind: OutlookKind.WORK, isSet: true },
      { date: '2026-12-18', kind: OutlookKind.OPEN, isSet: true },
      // No weather that far: nothing to say, unless the operator said.
      { date: '2026-12-19', kind: OutlookKind.UNKNOWN, isSet: false },
      { date: '2026-12-20', kind: OutlookKind.WET, isSet: true },
    ])
  })

  it('knows what the operator can set a day to', () => {
    for (const forecast of Object.values(PlannedForecast))
      expect(isPlannedForecast(forecast)).toBe(true)
    for (const other of ['unsure', 'unknown', '', null, 3])
      expect(isPlannedForecast(other)).toBe(false)
  })
})
