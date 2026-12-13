import { SITE_DOMAIN, TRACK_NAME, TRACK_PLACE } from './place'
import { NEW_RIDERS_INVITE, entryPhrase, raceDayPhrases } from './races'
import type { Race } from './track'
import { TRACK_TIME_ZONE } from './trackTime'

/**
 * The races as a calendar riders can subscribe to, so their phones keep up
 * when a race is added, moved or dropped (D21).
 */
export const CALENDAR_PATH = '/calendar.ics'

/** One race, to add to a calendar once. */
export function raceCalendarPath(date: string): string {
  return `/calendar/${date}.ics`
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

function hoursAfter(time: string, hours: number): string {
  const [h, m] = time.split(':').map(Number)
  const end = Math.min(h + hours, 23)
  return `${String(end).padStart(2, '0')}:${String(m).padStart(2, '0')}`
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

/** `'Gold Cup at Oak Mountain BMX'`, or `'BMX race at Oak Mountain'`; and the clinic. */
function summary(race: Race): string {
  const what = race.name
    ? `${race.name} at ${TRACK_NAME}`
    : 'BMX race at Oak Mountain'
  return race.clinic ? `${what}, free clinic first` : what
}

function event(race: Race, site: string, at: Date): string[] {
  const start = race.clinic?.start ?? race.practiceStart
  const details = [
    ...raceDayPhrases(race).map((phrase) => `${phrase}.`),
    ...(race.fee === null ? [] : [`${entryPhrase(race.fee)}.`]),
    ...(race.clinic ? ['', NEW_RIDERS_INVITE] : []),
    '',
    `Track status and schedule: ${site}`,
  ]
  return [
    'BEGIN:VEVENT',
    `UID:race-${race.date}@${SITE_DOMAIN}`,
    `DTSTAMP:${stamp(at)}`,
    `DTSTART;TZID=${TRACK_TIME_ZONE}:${local(race.date, start)}`,
    `DTEND;TZID=${TRACK_TIME_ZONE}:${local(race.date, hoursAfter(race.practiceEnd, RACING_HOURS))}`,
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
