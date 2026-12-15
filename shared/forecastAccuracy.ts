import { ADMIN_API } from './adminApp'
import { OutlookKind } from './outlook'
import { TrackStatus } from './track'
import { addDays, trackDate } from './trackTime'

/** Forecast accuracy on the admin page (user, 2026-12-13; PLAN D36). */

/** What happened on a day, as far as rain goes. */
export const Happened = {
  OPEN: 'open',
  WET: 'wet',
  /**
   * Closed for track work at any point that day: it says nothing about the
   * weather, so the day is left out of grading and the forecast's
   * suggestions (user, 2026-12-15).
   */
  WORK: 'work',
} as const
export type Happened = (typeof Happened)[keyof typeof Happened]

export interface StatusChange {
  status: TrackStatus
  /** When, as an ISO instant. */
  changedAt: string
}

/**
 * What happened each day from `from` to `until`, from the status the site
 * showed (user's choice): work if it showed closed for track work at any
 * point that day (user, 2026-12-15), else wet if it showed closed for wet at
 * any point, else open. A day before any status isn't there. `changes`
 * oldest first; one pass over them.
 */
export function happenings(
  from: string,
  until: string,
  changes: readonly StatusChange[],
): Map<string, Happened> {
  const days = new Map<string, Happened>()
  let next = 0
  let showing: TrackStatus | null = null
  // The status the day starts with: the last change before it.
  while (
    next < changes.length &&
    trackDate(new Date(changes[next].changedAt)) < from
  ) {
    showing = changes[next++].status
  }
  for (let date = from; date <= until; date = addDays(date, 1)) {
    const shown = new Set<TrackStatus>(showing ? [showing] : [])
    while (
      next < changes.length &&
      trackDate(new Date(changes[next].changedAt)) === date
    ) {
      showing = changes[next++].status
      shown.add(showing)
    }
    if (shown.has(TrackStatus.CLOSED_TRACK_WORK)) days.set(date, Happened.WORK)
    else if (shown.has(TrackStatus.CLOSED_WET)) days.set(date, Happened.WET)
    else if (shown.has(TrackStatus.OPEN)) days.set(date, Happened.OPEN)
  }
  return days
}

export const Grade = { HIT: 'hit', MISS: 'miss', MAYBE: 'maybe' } as const
export type Grade = (typeof Grade)[keyof typeof Grade]

/** The forecast each kind makes about the rain; others make none. */
const SAYS: Partial<Record<OutlookKind, Happened>> = {
  [OutlookKind.OPEN]: Happened.OPEN,
  [OutlookKind.WET]: Happened.WET,
}

/**
 * Likely open or likely closed (wet) against what happened; could go either
 * way is counted but not graded; a forecast of track work, no forecast, and
 * a day closed for track work aren't graded or counted.
 */
export function grade(
  forecast: OutlookKind | null,
  happened: Happened | null,
): Grade | null {
  if (forecast === null || happened === null || happened === Happened.WORK)
    return null
  if (forecast === OutlookKind.UNSURE) return Grade.MAYBE
  const says = SAYS[forecast]
  if (!says) return null
  return says === happened ? Grade.HIT : Grade.MISS
}

/** A past day: what riders saw the day before, the 6 AM forecast, and what happened. */
export interface GradedDay {
  date: string
  dayBefore: OutlookKind | null
  morning: OutlookKind | null
  happened: Happened | null
}

export type Forecast = 'dayBefore' | 'morning'

export interface Tally {
  hits: number
  misses: number
  /** Could go either way: counted, not graded. */
  maybes: number
  saidOpenWasWet: number
  saidWetWasOpen: number
}

/** How one forecast did on the days from `from` on. */
export function tally(
  days: readonly GradedDay[],
  from: string,
  forecast: Forecast,
): Tally {
  const count: Tally = {
    hits: 0,
    misses: 0,
    maybes: 0,
    saidOpenWasWet: 0,
    saidWetWasOpen: 0,
  }
  for (const day of days) {
    if (day.date < from) continue
    const said = day[forecast]
    const graded = grade(said, day.happened)
    if (graded === Grade.HIT) count.hits++
    else if (graded === Grade.MAYBE) count.maybes++
    else if (graded === Grade.MISS) {
      count.misses++
      if (said === OutlookKind.OPEN) count.saidOpenWasWet++
      else count.saidWetWasOpen++
    }
  }
  return count
}

/** The share of graded days it got right, or null with none graded. */
export const accuracy = (count: Tally): number | null =>
  count.hits + count.misses ? count.hits / (count.hits + count.misses) : null

/** The admin's Forecast tab reads the past days here. */
export const ACCURACY_PATH = `${ADMIN_API}/accuracy`
/** How far back the Forecast tab goes: a year. */
export const ACCURACY_DAYS = 365

export interface AccuracyReply {
  /** Days from ACCURACY_DAYS ago to yesterday with a forecast, oldest first. */
  days: GradedDay[]
}
