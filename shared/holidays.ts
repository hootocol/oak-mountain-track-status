import { addDays, trackDate, trackTimeOfDay } from './trackTime'

/**
 * The days the top of the front page dresses up for (user, 2026-12-14),
 * by the track's own clock.
 */
export const Holiday = {
  NEW_YEARS_EVE: 'new_years_eve',
  NEW_YEARS_DAY: 'new_years_day',
  VALENTINES: 'valentines',
  ST_PATRICKS: 'st_patricks',
  GOOD_FRIDAY: 'good_friday',
  HOLY_SATURDAY: 'holy_saturday',
  EASTER: 'easter',
  MEMORIAL_DAY: 'memorial_day',
  FOURTH_OF_JULY: 'fourth_of_july',
  HALLOWEEN: 'halloween',
  VETERANS_DAY: 'veterans_day',
  THANKSGIVING: 'thanksgiving',
  CHRISTMAS_EVE: 'christmas_eve',
  CHRISTMAS: 'christmas',
} as const
export type Holiday = (typeof Holiday)[keyof typeof Holiday]

export interface HolidayLook {
  holiday: Holiday
  /** Memorial Day morning: the flag at half-staff until noon, as tradition calls for. */
  halfStaff: boolean
  /** The Fourth of July after dark, when the fireworks come out. */
  dark: boolean
}

/** Christmas Eve's look starts at 5 pm; New Year's Eve's at 6 pm. */
const CHRISTMAS_EVE_FROM = '17:00'
const NEW_YEARS_EVE_FROM = '18:00'
const NOON = '12:00'
const CHRISTMAS_EVE_DAY = '12-24'
const CHRISTMAS_DAY = '12-25'
/** Santa takes off earlier than the night sky: noon (user, 2026-12-23). */
const SANTA_FLIES_FROM = NOON
/** Moto wears a Santa hat from December 22 through Christmas Day (user, 2026-12-23). */
const SANTA_HAT_FROM = '12-22'
const SANTA_HAT_UNTIL = CHRISTMAS_DAY
const FOURTH_DARK_FROM = '20:30'

const pad = (n: number) => String(n).padStart(2, '0')
const ymd = (year: number, month: number, day: number) =>
  `${year}-${pad(month)}-${pad(day)}`

/** Easter Sunday (Gregorian), `YYYY-MM-DD`: the anonymous Gregorian algorithm. */
export function easterSunday(year: number): string {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return ymd(year, month, day)
}

/** 0 for Sunday through 6 for Saturday. */
function weekday(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

const MONDAY = 1
const THURSDAY = 4

/** The last Monday in May. */
function memorialDay(year: number): string {
  const last = 31
  return ymd(year, 5, last - ((weekday(year, 5, last) - MONDAY + 7) % 7))
}

/** The fourth Thursday in November. */
function thanksgiving(year: number): string {
  const first = 1 + ((THURSDAY - weekday(year, 11, 1) + 7) % 7)
  return ymd(year, 11, first + 21)
}

function holidayOn(date: string, time: string): Holiday | null {
  const year = Number(date.slice(0, 4))
  const monthDay = date.slice(5)
  switch (monthDay) {
    case '01-01':
      return Holiday.NEW_YEARS_DAY
    case '02-14':
      return Holiday.VALENTINES
    case '03-17':
      return Holiday.ST_PATRICKS
    case '07-04':
      return Holiday.FOURTH_OF_JULY
    case '10-31':
      return Holiday.HALLOWEEN
    case '11-11':
      return Holiday.VETERANS_DAY
    case CHRISTMAS_EVE_DAY:
      return time >= CHRISTMAS_EVE_FROM ? Holiday.CHRISTMAS_EVE : null
    case CHRISTMAS_DAY:
      return Holiday.CHRISTMAS
    case '12-31':
      return time >= NEW_YEARS_EVE_FROM ? Holiday.NEW_YEARS_EVE : null
  }
  const easter = easterSunday(year)
  if (date === easter) return Holiday.EASTER
  if (date === addDays(easter, -1)) return Holiday.HOLY_SATURDAY
  if (date === addDays(easter, -2)) return Holiday.GOOD_FRIDAY
  if (date === memorialDay(year)) return Holiday.MEMORIAL_DAY
  if (date === thanksgiving(year)) return Holiday.THANKSGIVING
  return null
}

/**
 * Whether Santa is flying across the top of the front page: Christmas Eve
 * from noon to midnight by the track's clock, over the ordinary header
 * until the night sky comes out at 5 pm.
 */
export function santaFlies(now: Date): boolean {
  return (
    trackDate(now).slice(5) === CHRISTMAS_EVE_DAY &&
    trackTimeOfDay(now) >= SANTA_FLIES_FROM
  )
}

/** Whether Moto wears its Santa hat: December 22 to the end of Christmas Day at the track. */
export function santaHatOn(now: Date): boolean {
  const monthDay = trackDate(now).slice(5)
  return monthDay >= SANTA_HAT_FROM && monthDay <= SANTA_HAT_UNTIL
}

/** The holiday look for this moment at the track, or null on an ordinary day. */
export function holidayAt(now: Date): HolidayLook | null {
  const date = trackDate(now)
  const time = trackTimeOfDay(now)
  const holiday = holidayOn(date, time)
  if (!holiday) return null
  return {
    holiday,
    halfStaff: holiday === Holiday.MEMORIAL_DAY && time < NOON,
    dark: holiday === Holiday.FOURTH_OF_JULY && time >= FOURTH_DARK_FROM,
  }
}
