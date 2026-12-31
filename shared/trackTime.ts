/** The track's own clock: race dates, times and "today" are Pelham's (D12). */
export const TRACK_TIME_ZONE = 'America/Chicago'

const trackClock = new Intl.DateTimeFormat('en-US', {
  timeZone: TRACK_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** The track's date (`YYYY-MM-DD`) and time (`HH:MM`) at an instant. */
function atTrack(instant: Date): { date: string; time: string } {
  const part = Object.fromEntries(
    trackClock.formatToParts(instant).map((p) => [p.type, p.value]),
  )
  return {
    date: `${part.year}-${part.month}-${part.day}`,
    time: `${part.hour}:${part.minute}`,
  }
}

export function trackDate(now: Date): string {
  return atTrack(now).date
}

/** The track's time of day, `HH:MM`. */
export function trackTimeOfDay(now: Date): string {
  return atTrack(now).time
}

/** A wall-clock reading as if it were UTC, in milliseconds. */
const asUtc = (date: string, time: string) => Date.parse(`${date}T${time}:00Z`)

/**
 * The instant the track's clock reads `time` on `date`, as an ISO string: the
 * other way from `atTrack`, daylight saving and all. Corrected twice, since
 * the offset may change between the guess and the answer.
 */
export function trackInstant(date: string, time: string): string {
  const wanted = asUtc(date, time)
  let at = wanted
  for (let i = 0; i < 2; i++) {
    const seen = atTrack(new Date(at))
    at += wanted - asUtc(seen.date, seen.time)
  }
  return new Date(at).toISOString()
}

/** A date's shape, `YYYY-MM-DD`, whether or not it's a real day. */
export const DATE = /^(\d{4})-(\d{2})-(\d{2})$/
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/** A date as midnight UTC, for calendar arithmetic free of time zones. */
function calendarDay(date: string): Date {
  const [, y, m, d] = DATE.exec(date) ?? []
  return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)))
}

function dateOf(day: Date): string {
  return day.toISOString().slice(0, 10)
}

export function isTrackDate(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    DATE.test(value) &&
    dateOf(calendarDay(value)) === value
  )
}

export function isClockTime(value: unknown): value is string {
  return typeof value === 'string' && TIME.test(value)
}

/** `'18:45'` as `'6:45 pm'`. */
export function formatClock(time: string): string {
  const [hour, minute] = time.split(':')
  const h = Number(hour)
  return `${h % 12 === 0 ? 12 : h % 12}:${minute} ${h < 12 ? 'am' : 'pm'}`
}

const LAST_MINUTE = 24 * 60 - 1

/** An `HH:MM` time moved by some minutes, kept within the same day. */
export function shiftClock(time: string, minutes: number): string {
  const [h, m] = time.split(':').map(Number)
  const at = Math.min(Math.max(h * 60 + m + minutes, 0), LAST_MINUTE)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(Math.floor(at / 60))}:${pad(at % 60)}`
}

/** `'09:00'`, `'10:30'` as `'9:00 am to 10:30 am'`. */
export function clockWindow(start: string, end: string): string {
  return `${formatClock(start)} to ${formatClock(end)}`
}

/** A race's practice & registration, as `'9:00 am to 10:30 am'`. */
export function practiceWindow(race: {
  practiceStart: string
  practiceEnd: string
}): string {
  return clockWindow(race.practiceStart, race.practiceEnd)
}

const longDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'long',
  month: 'long',
  day: 'numeric',
})
const shortDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
})
const shortDateWithYear = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

const weekdayLongDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'long',
  month: 'short',
  day: 'numeric',
})

/**
 * `'2026-12-30'` as `'Wednesday, Dec 30'`: today's date on the status (user,
 * 2026-12-30), short enough for one line on a phone.
 */
export function formatTodayDate(date: string): string {
  return weekdayLongDate.format(calendarDay(date))
}

/** `'2026-12-19'` as `'Saturday, December 19'`. */
export function formatTrackDate(date: string): string {
  return longDate.format(calendarDay(date))
}

const monthAndYear = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
})

/** `'2027-01-09'` as `'January 2027'`. */
export function formatMonth(date: string): string {
  return monthAndYear.format(calendarDay(date))
}

/** Dated things under their month (`'March 2027'`), in the order given. */
export function byMonth<T extends { date: string }>(
  items: readonly T[],
): { month: string; items: T[] }[] {
  const months: { month: string; items: T[] }[] = []
  for (const item of items) {
    const month = formatMonth(item.date)
    const last = months.at(-1)
    if (last?.month === month) last.items.push(item)
    else months.push({ month, items: [item] })
  }
  return months
}

const weekdayShortDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'short',
  month: 'short',
  day: 'numeric',
})

/** `'2027-01-09'` as `'Sat, Jan 9'`. */
export function formatShortDate(date: string): string {
  return weekdayShortDate.format(calendarDay(date))
}

const weekday = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'long',
})

/** `'2027-03-06'` as `'Saturday'`. */
export function formatWeekday(date: string): string {
  return weekday.format(calendarDay(date))
}

/** `'Dec 14'`: a day on a chart's axis. */
export function formatDayMonth(date: string): string {
  return shortDate.format(calendarDay(date))
}

/** A date in pieces, for a number plate: `{ weekday: 'Sat', day: '9', month: 'Jan' }`. */
export function datePlate(date: string): {
  weekday: string
  day: string
  month: string
} {
  const part = Object.fromEntries(
    weekdayShortDate
      .formatToParts(calendarDay(date))
      .map((p) => [p.type, p.value]),
  )
  return { weekday: part.weekday, day: part.day, month: part.month }
}

/** When something was set, as `'today at 7:42 am'`, in track time. */
export function formatUpdated(instant: string, now: Date): string {
  const { date, time } = atTrack(new Date(instant))
  const today = trackDate(now)
  const day =
    date === today
      ? 'today'
      : date === addDays(today, -1)
        ? 'yesterday'
        : date.slice(0, 4) === today.slice(0, 4)
          ? shortDate.format(calendarDay(date))
          : shortDateWithYear.format(calendarDay(date))
  return `${day} at ${formatClock(time)}`
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Days from `from` to `to`, two track dates: 0 for the same day. */
export const daysBetween = (from: string, to: string) =>
  Math.round((calendarDay(to).getTime() - calendarDay(from).getTime()) / DAY_MS)

/** Whether `now` is on or after `date` at `time`, track time. */
export function hasPassed(date: string, time: string, now: Date): boolean {
  const today = trackDate(now)
  return today > date || (today === date && trackTimeOfDay(now) >= time)
}

/**
 * A daily stretch of track time some days ahead of a date, like an alert
 * that goes from 10 am three days before a race: a run that missed it
 * sends nothing at night.
 */
export interface DayWindow {
  daysBefore: number
  /** Track time, `HH:MM`: from, and up to but not including. */
  from: string
  until: string
}

/** The day `window` is open for `date`. */
export const windowDay = (window: DayWindow, date: string) =>
  addDays(date, -window.daysBefore)

/** The date whose `window` is open now, or null outside it. */
export function windowDue(window: DayWindow, now: Date): string | null {
  const time = trackTimeOfDay(now)
  return time >= window.from && time < window.until
    ? addDays(trackDate(now), window.daysBefore)
    : null
}

export function addDays(date: string, days: number): string {
  const day = calendarDay(date)
  day.setUTCDate(day.getUTCDate() + days)
  return dateOf(day)
}

const SATURDAY = 6

/** Every Saturday of a month (`month` 1–12). */
export function saturdaysIn(year: number, month: number): string[] {
  const days: string[] = []
  const day = new Date(Date.UTC(year, month - 1, 1))
  while (day.getUTCMonth() === month - 1) {
    if (day.getUTCDay() === SATURDAY) days.push(dateOf(day))
    day.setUTCDate(day.getUTCDate() + 1)
  }
  return days
}

const instant = new Intl.DateTimeFormat('en-US', {
  timeZone: TRACK_TIME_ZONE,
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
})

/** A moment as the site keeps it: UTC, to the minute (`2026-12-16T15:00Z`). */
export const utcMinute = (at: Date) => `${at.toISOString().slice(0, 16)}Z`

/** Whether a value is written as `utcMinute` writes it. */
export const UTC_MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/

/** An instant as `'Thu, Dec 3, 2026, 9:10 am'`, in track time. */
export function formatInstant(at: string): string {
  const when = new Date(at)
  return `${instant.format(when)}, ${formatClock(atTrack(when).time)}`
}

const HOUR = 60 * 60 * 1000

/** How long from one instant to another, in whole days and hours. */
export function formatDuration(from: string, to: string): string {
  const hours = Math.floor((Date.parse(to) - Date.parse(from)) / HOUR)
  if (hours < 1) return 'under an hour'
  const count = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`
  const days = Math.floor(hours / 24)
  const rest = hours % 24
  if (days === 0) return count(rest, 'hour')
  return rest === 0
    ? count(days, 'day')
    : `${count(days, 'day')} ${count(rest, 'hour')}`
}
