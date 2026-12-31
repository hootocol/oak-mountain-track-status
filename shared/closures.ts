import {
  CLOSURE_REASON,
  TrackStatus,
  type ClosedStatus,
  type StatusChange,
} from './track'
import {
  formatClock,
  formatDuration,
  formatMonth,
  formatShortDate,
  formatTodayDate,
  trackDate,
  trackInstant,
  trackTimeOfDay,
} from './trackTime'

/** A status change as it's kept, with its row's id: what a closure is named by. */
export interface StatusRecord extends StatusChange {
  id: number
}

/**
 * One closure in the log: from the change that closed the track to the one
 * that ended it, named by the id of its first change. `to` is null while it
 * still goes on.
 */
export interface Closure {
  id: number
  reason: ClosedStatus
  from: string
  to: string | null
}

/**
 * The closures in a run of status changes, oldest first in, newest first out.
 * Setting the same closure again refreshes it (D5): it's still one closure. A
 * closure ends at the next change of status, to open or to another reason.
 */
export function closureLog(changes: readonly StatusRecord[]): Closure[] {
  const log: Closure[] = []
  let current = null as Closure | null
  for (const { id, status, changedAt } of changes) {
    if (current?.reason === status) continue
    if (current) log.push({ ...current, to: changedAt })
    current =
      status === TrackStatus.OPEN
        ? null
        : { id, reason: status, from: changedAt, to: null }
  }
  if (current) log.push(current)
  return log.reverse()
}

/** Why a fix to a closure was turned away (user, 2026-12-30). */
export const ClosureProblem = {
  NOT_FOUND:
    "That closure isn't on the log any more. Reload the page to see the log as it is now.",
  REASON: 'Pick wet track or track work.',
  TIMES: 'Give the date and time the track closed and reopened.',
  ORDER: 'The track has to reopen after it closed.',
  FUTURE: "A closure can't end, or start, later than now.",
  STILL_CLOSED:
    "The closure going on now ends when the track is set to Open on Today. It can't be reopened or deleted here.",
  OVERLAP:
    'Those times run past the status change before or after this closure. Fix that one first.',
} as const

/** A closure's times as the admin sends them: full UTC instants. */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{3})?)?Z$/

/** A real instant: no Feb 30 read as March 2 (review, 2026-12-30). */
const isInstant = (value: unknown): value is string =>
  typeof value === 'string' &&
  INSTANT.test(value) &&
  !isNaN(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 16) === value.slice(0, 16)

const isClosedStatus = (value: unknown): value is ClosedStatus =>
  value === TrackStatus.CLOSED_WET || value === TrackStatus.CLOSED_TRACK_WORK

/** A fix to a closure, checked: `to` null keeps the one going on now going. */
export interface ClosureFix {
  reason: ClosedStatus
  from: string
  to: string | null
}

/**
 * What's wrong with a fix as sent, before the log is looked at, or null: the
 * admin page checks this too, so a mistake is shown at once.
 */
export function closureFixProblem(
  fix: { reason: unknown; from: unknown; to: unknown },
  isGoing: boolean,
): string | null {
  if (!isClosedStatus(fix.reason)) return ClosureProblem.REASON
  if (!isInstant(fix.from)) return ClosureProblem.TIMES
  if (isGoing) return fix.to === null ? null : ClosureProblem.STILL_CLOSED
  if (!isInstant(fix.to)) return ClosureProblem.TIMES
  if (Date.parse(fix.to) <= Date.parse(fix.from)) return ClosureProblem.ORDER
  return null
}

/** What a day was at the track: on the closure chart (user, 2026-12-30). */
export const DayKind = {
  /** Before the log began. */
  NONE: 'none',
  OPEN: 'open',
  /** Closed for some of the riding day. */
  PART: 'part',
  /** Closed for the whole riding day. */
  ALL: 'all',
} as const
export type DayKind = (typeof DayKind)[keyof typeof DayKind]

/**
 * The riding day the chart judges by (user, 2026-12-30): a closure only
 * overnight leaves the day open.
 */
export const RIDING_DAY = { start: '08:00', end: '19:00' } as const

export interface ClosureDay {
  date: string
  kind: DayKind
  /** What closed the most of the day, if anything did. */
  reason: ClosedStatus | null
  /** The closures that day, oldest first. */
  closures: Closure[]
}

/**
 * A day on the chart: closed all of 8 am to 7 pm, part of it, or open; or no
 * record yet, before `since`, the first change kept. A closure still going
 * on counts through the end of today.
 */
export function closureDay(
  log: readonly Closure[],
  date: string,
  since: string | null,
  now: Date,
): ClosureDay {
  const none = { date, kind: DayKind.NONE, reason: null, closures: [] }
  if (since === null || date < trackDate(new Date(since))) return none
  const start = Date.parse(trackInstant(date, RIDING_DAY.start))
  const end = Date.parse(trackInstant(date, RIDING_DAY.end))
  const closed = new Map<ClosedStatus, number>()
  const closures: Closure[] = []
  let total = 0
  for (const closure of log) {
    const from = Math.max(start, Date.parse(closure.from))
    const to = Math.min(
      end,
      closure.to === null
        ? Math.max(end, now.getTime())
        : Date.parse(closure.to),
    )
    if (to <= from) continue
    closures.push(closure)
    closed.set(closure.reason, (closed.get(closure.reason) ?? 0) + to - from)
    total += to - from
  }
  if (total === 0) return { ...none, kind: DayKind.OPEN }
  let reason = null as ClosedStatus | null
  for (const [r, length] of closed)
    if (reason === null || length > (closed.get(reason) ?? 0)) reason = r
  return {
    date,
    kind: total >= end - start ? DayKind.ALL : DayKind.PART,
    reason,
    closures: closures.reverse(),
  }
}

const monthStart = (month: string) => `${month}-01`

/** The days of a month, `YYYY-MM`, through today: a past month whole. */
export function monthDays(
  log: readonly Closure[],
  month: string,
  since: string | null,
  now: Date,
): ClosureDay[] {
  const today = trackDate(now)
  const [year, m] = month.split('-').map(Number)
  const length = new Date(Date.UTC(year, m, 0)).getUTCDate()
  const days: ClosureDay[] = []
  for (let day = 1; day <= length; day++) {
    const date = `${month}-${String(day).padStart(2, '0')}`
    if (date > today) break
    days.push(closureDay(log, date, since, now))
  }
  return days
}

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`

/** A month in a line: `'3 days closed all day, 4 closed part of the day'`. */
export function monthSummary(month: readonly ClosureDay[]): string {
  const all = month.filter((d) => d.kind === DayKind.ALL).length
  const part = month.filter((d) => d.kind === DayKind.PART).length
  if (all === 0 && part === 0)
    return month.some((d) => d.kind === DayKind.OPEN)
      ? 'Open every day on record'
      : 'No record yet'
  if (part === 0) return `${days(all)} closed all day`
  if (all === 0) return `${days(part)} closed part of the day`
  return `${days(all)} closed all day, ${part} closed part of the day`
}

/** `'Tue, Dec 22 at 3:05 pm'`. */
const at = (instant: string) => {
  const when = new Date(instant)
  return `${formatShortDate(trackDate(when))} at ${formatClock(trackTimeOfDay(when))}`
}

const reasonWords = (reason: ClosedStatus) =>
  CLOSURE_REASON[reason].toLowerCase()

/** `'wet track (closed Tue, Dec 22 at 3:05 pm, reopened Sat, Dec 26 at 9:57 am)'`. */
const closureWords = (c: Closure) =>
  `${reasonWords(c.reason)} (closed ${at(c.from)}, ${c.to === null ? 'still closed' : `reopened ${at(c.to)}`})`

/** What happened on a day, for a tap on the chart. */
export function dayNote(day: ClosureDay): string {
  const when = formatTodayDate(day.date)
  if (day.kind === DayKind.NONE) return `${when}: before the log began.`
  if (day.kind === DayKind.OPEN) return `${when}: open.`
  const how =
    day.kind === DayKind.ALL ? 'closed all day' : 'closed part of the day'
  if (day.closures.length === 1)
    return `${when}: ${how}, ${closureWords(day.closures[0])}.`
  return `${when}: ${how}: ${day.closures.map(closureWords).join('; ')}.`
}

/** The months the chart goes back through: a year at most, no further than the log. */
export function calendarMonths(since: string | null, today: string): string[] {
  const last = today.slice(0, 7)
  const [year, month] = last.split('-').map(Number)
  const yearBack = `${month === 12 ? year : year - 1}-${String((month % 12) + 1).padStart(2, '0')}`
  const first = since === null ? last : trackDate(new Date(since)).slice(0, 7)
  const months: string[] = []
  let y = year
  let m = month
  for (;;) {
    const at = `${y}-${String(m).padStart(2, '0')}`
    if (at < first || at < yearBack) break
    months.unshift(at)
    if (--m === 0) {
      m = 12
      y--
    }
  }
  // Never none, even with the phone's clock behind the log's start.
  return months.length ? months : [last]
}

/** `'Tue, Dec 22, 3:05 pm'`. */
const moment = (instant: string) => {
  const when = new Date(instant)
  return `${formatShortDate(trackDate(when))}, ${formatClock(trackTimeOfDay(when))}`
}

/** When a closure began: `'Tue, Dec 22, 3:05 pm'`. */
export const closureStart = (closure: Closure): string => moment(closure.from)

/** How long a closure ran: `'3 days 18 hours'`, or `'Still closed'`. */
export const closureLength = (closure: Closure): string =>
  closure.to === null
    ? 'Still closed'
    : formatDuration(closure.from, closure.to)

/**
 * When a closure ran, in a line: `'Tue, Dec 22, 3:05 pm to Sat, Dec 26, 9:57
 * am'`, the end's time alone when it ended the same day.
 */
export function closureSpan(closure: Closure): string {
  if (closure.to === null) return `Since ${moment(closure.from)}`
  const end = new Date(closure.to)
  const sameDay = trackDate(new Date(closure.from)) === trackDate(end)
  return `${moment(closure.from)} to ${sameDay ? formatClock(trackTimeOfDay(end)) : moment(closure.to)}`
}

/** The log in months, by when each closure began, newest first: `'December 2026'`. */
export function logByMonth(
  log: readonly Closure[],
): { month: string; closures: Closure[] }[] {
  const months: { month: string; closures: Closure[] }[] = []
  for (const closure of log) {
    const month = formatMonth(
      monthStart(trackDate(new Date(closure.from)).slice(0, 7)),
    )
    const last = months.at(-1)
    if (last?.month === month) last.closures.push(closure)
    else months.push({ month, closures: [closure] })
  }
  return months
}
