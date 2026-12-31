import { SITE_DOMAIN, TRACK_NAME, TRACK_PLACE } from './place'
import {
  NEW_RIDERS_INVITE,
  RaceOffWord,
  entryPhrase,
  pointsPhrase,
  raceDayPhrases,
  raceOff,
  makeupNote,
  raceName,
} from './races'
import { clinicsPhrase, hasClinics } from './clinics'
import { RaceState, type Race } from './track'
import { DATE, TRACK_TIME_ZONE, shiftClock } from './trackTime'

/**
 * The races as a calendar riders can subscribe to, so their phones keep up
 * when a race is added, moved or dropped (D21).
 */
export const CALENDAR_PATH = '/calendar.ics'

/** One race's calendar file is `/calendar/<date>.ics`. */
const RACE_CALENDAR_DIR = '/calendar/'
/** A calendar file's ending. */
export const ICS = '.ics'

/** One race, to add to a calendar once. */
export function raceCalendarPath(date: string): string {
  return `${RACE_CALENDAR_DIR}${date}${ICS}`
}

/** The race date a calendar file's address is for, or null when it isn't one. */
export function raceCalendarDate(path: string): string | null {
  if (!path.startsWith(RACE_CALENDAR_DIR) || !path.endsWith(ICS)) return null
  const date = path.slice(RACE_CALENDAR_DIR.length, -ICS.length)
  return DATE.test(date) ? date : null
}

export const CALENDAR_NAME = 'Oak Mountain BMX races'

/** Racing has no set end; the event blocks this long after it starts. */
const RACING_HOURS = 2

/** Text escaped the way iCalendar wants it (RFC 5545 3.3.11). */
function text(value: string): string {
  return value.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n')
}

/** A line folded to 75 bytes, carrying on after a space (RFC 5545 3.1). */
function fold(line: string): string {
  const encoder = new TextEncoder()
  const parts: string[] = []
  let part = ''
  for (const char of line) {
    // The first line has 75 bytes; the rest give one to the leading space.
    const room = parts.length === 0 ? 75 : 74
    if (encoder.encode(part + char).length > room) {
      parts.push(part)
      part = ''
    }
    part += char
  }
  parts.push(part)
  return parts.join('\r\n ')
}

/** `'2026-12-19'`, `'09:00'` as `'20261219T090000'`. */
function local(date: string, time: string): string {
  return `${date.replace(/-/g, '')}T${time.replace(':', '')}00`
}

function stamp(at: Date): string {
  return `${at.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`
}

/** Central time's rules, so calendars needn't know them. */
const TIME_ZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${TRACK_TIME_ZONE}`,
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:-0600',
  'TZOFFSETTO:-0500',
  'TZNAME:CDT',
  'DTSTART:19700308T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:-0500',
  'TZOFFSETTO:-0600',
  'TZNAME:CST',
  'DTSTART:19701101T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
]

/**
 * `'Gold Cup at Oak Mountain BMX'`, `'Makeup race at Oak Mountain BMX'`, or
 * `'BMX race at Oak Mountain'`; and its clinics.
 */
function summary(race: Race): string {
  const name = raceName(race)
  const what = name ? `${name} at ${TRACK_NAME}` : 'BMX race at Oak Mountain'
  // A race that's off says so first: "Cancelled: ..." (D27).
  if (race.state !== RaceState.ON) return `${RaceOffWord[race.state]}: ${what}`
  return hasClinics(race)
    ? `${what}, ${clinicsPhrase(race.clinics).toLowerCase()} first`
    : what
}

function event(race: Race, site: string, at: Date): string[] {
  // Clinics are kept earliest first.
  const start = race.clinics[0]?.start ?? race.practiceStart
  // A race that's off gives only why: no times, fee or invitation (D27).
  const off = raceOff(race)
  const note = makeupNote(race)
  const details = [
    // A makeup says which race it makes up (D42).
    ...(note ? [`${note}.`] : []),
    ...(off
      ? [`${off}.`]
      : [
          ...raceDayPhrases(race).map((phrase) => `${phrase}.`),
          `${pointsPhrase(race.points)}.`,
          ...(race.fee === null ? [] : [`${entryPhrase(race.fee)}.`]),
          ...(hasClinics(race) ? ['', NEW_RIDERS_INVITE] : []),
        ]),
    '',
    `Track status and schedule: ${site}`,
  ]
  return [
    'BEGIN:VEVENT',
    `UID:race-${race.date}@${SITE_DOMAIN}`,
    `DTSTAMP:${stamp(at)}`,
    // Calendars show a race that's off struck through, or drop it.
    ...(off ? ['STATUS:CANCELLED'] : []),
    `DTSTART;TZID=${TRACK_TIME_ZONE}:${local(race.date, start)}`,
    `DTEND;TZID=${TRACK_TIME_ZONE}:${local(race.date, shiftClock(race.practiceEnd, RACING_HOURS * 60))}`,
    `SUMMARY:${text(summary(race))}`,
    `LOCATION:${text(TRACK_PLACE)}`,
    `DESCRIPTION:${text(details.join('\n'))}`,
    `URL:${site}/schedule`,
    'END:VEVENT',
  ]
}

/** The races as an iCalendar file, `site` being the address they came from. */
export function raceCalendar(races: Race[], site: string, at: Date): string {
  const calendar = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Oak Mountain BMX//Track Status//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${CALENDAR_NAME}`,
    `X-WR-TIMEZONE:${TRACK_TIME_ZONE}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT1H',
    'X-PUBLISHED-TTL:PT1H',
    ...TIME_ZONE,
    ...races.flatMap((race) => event(race, site, at)),
    'END:VCALENDAR',
  ]
  return `${calendar.map(fold).join('\r\n')}\r\n`
}
