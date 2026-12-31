import { describe, expect, it } from 'vitest'
import { RacePoints } from './races'
import {
  raceCalendar,
  raceCalendarDate,
  raceCalendarPath,
} from './calendarFeed'
import { RaceState, type Race, ClinicKind } from './track'
import { newClinic } from './clinics'

const SITE = 'https://bmxtrackstatus.com'
const STAMP = new Date('2026-12-12T15:30:00Z')
const RACE: Race = {
  date: '2026-12-19',
  practiceStart: '09:00',
  practiceEnd: '10:30',
  clinics: [],
  name: null,
  fee: null,
  points: RacePoints.SINGLE,
  state: RaceState.ON,
  postponedTo: null,
  makeupFor: null,
}
const WITH_CLINIC: Race = {
  ...RACE,
  clinics: [newClinic(ClinicKind.CLINIC, '08:00', '09:00')],
}

/** The calendar's lines, unfolded, without the line breaks. */
function lines(calendar: string): string[] {
  return calendar.replace(/\r\n /g, '').split('\r\n')
}

/** The lines of each event. */
function events(calendar: string): string[][] {
  const all = lines(calendar)
  const found: string[][] = []
  all.forEach((line, i) => {
    if (line === 'BEGIN:VEVENT') {
      found.push(all.slice(i + 1, all.indexOf('END:VEVENT', i)))
    }
  })
  return found
}

describe('the race calendar riders subscribe to', () => {
  it('is a named calendar in track time, that phones check every hour', () => {
    const calendar = lines(raceCalendar([RACE], SITE, STAMP))
    expect(calendar[0]).toBe('BEGIN:VCALENDAR')
    expect(calendar).toContain('VERSION:2.0')
    expect(calendar).toContain('X-WR-CALNAME:Oak Mountain BMX races')
    expect(calendar).toContain('REFRESH-INTERVAL;VALUE=DURATION:PT1H')
    expect(calendar).toContain('X-PUBLISHED-TTL:PT1H')
    expect(calendar).toContain('TZID:America/Chicago')
    expect(calendar.at(-2)).toBe('END:VCALENDAR')
    expect(calendar.at(-1)).toBe('')
  })

  it('uses the line breaks calendars expect', () => {
    const calendar = raceCalendar([RACE], SITE, STAMP)
    expect(calendar.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/)
  })

  it('makes each race an event, from practice to two hours after racing starts', () => {
    const [event] = events(raceCalendar([RACE], SITE, STAMP))
    expect(event).toEqual(
      expect.arrayContaining([
        'UID:race-2026-12-19@bmxtrackstatus.com',
        'DTSTAMP:20261212T153000Z',
        'DTSTART;TZID=America/Chicago:20261219T090000',
        'DTEND;TZID=America/Chicago:20261219T123000',
        'SUMMARY:BMX race at Oak Mountain',
        'LOCATION:Oak Mountain BMX Track\\, Pelham\\, AL',
        `URL:${SITE}/schedule`,
      ]),
    )
    expect(event.find((l) => l.startsWith('DESCRIPTION:'))).toBe(
      `DESCRIPTION:Practice & registration 9:00 am to 10:30 am.\\nRacing starts right after.\\nSingle point.\\n\\nTrack status and schedule: ${SITE}`,
    )
  })

  it("keeps a race that's off, marked cancelled, saying why", () => {
    const [cancelled, postponed] = events(
      raceCalendar(
        [
          { ...RACE, state: RaceState.CANCELLED },
          {
            ...RACE,
            date: '2026-12-26',
            name: 'Gold Cup',
            state: RaceState.POSTPONED,
            postponedTo: '2027-01-09',
          },
        ],
        SITE,
        STAMP,
      ),
    )
    expect(cancelled).toEqual(
      expect.arrayContaining([
        'STATUS:CANCELLED',
        'SUMMARY:Cancelled: BMX race at Oak Mountain',
      ]),
    )
    expect(postponed).toEqual(
      expect.arrayContaining([
        'STATUS:CANCELLED',
        'SUMMARY:Postponed: Gold Cup at Oak Mountain BMX',
      ]),
    )
    expect(postponed.find((l) => l.startsWith('DESCRIPTION:'))).toBe(
      `DESCRIPTION:Postponed to Saturday\\, January 9.\\n\\nTrack status and schedule: ${SITE}`,
    )
    // A race that's on says nothing about it.
    const [on] = events(raceCalendar([RACE], SITE, STAMP))
    expect(on.some((l) => l.startsWith('STATUS:'))).toBe(false)
  })

  it('starts with the earliest clinic, and names both (D54)', () => {
    const both: Race = {
      ...RACE,
      clinics: [
        newClinic(ClinicKind.STRIDER, '07:30', '08:00'),
        newClinic(ClinicKind.CLINIC, '08:00', '09:00'),
      ],
    }
    const [event] = events(raceCalendar([both], SITE, STAMP))
    expect(event).toContain('DTSTART;TZID=America/Chicago:20261219T073000')
    expect(event).toContain(
      'SUMMARY:BMX race at Oak Mountain\\, free clinic and strider clinic first',
    )
    expect(event.find((l) => l.startsWith('DESCRIPTION:'))).toMatch(
      /^DESCRIPTION:Free strider clinic 7:30 am to 8:00 am\.\\nFree clinic with Coach Donna 8:00 am to 9:00 am\.\\nPractice/,
    )
  })

  it('starts with the clinic when there is one, and invites new riders', () => {
    const [event] = events(raceCalendar([WITH_CLINIC], SITE, STAMP))
    expect(event).toContain('DTSTART;TZID=America/Chicago:20261219T080000')
    expect(event).toContain(
      'SUMMARY:BMX race at Oak Mountain\\, free clinic first',
    )
    expect(event.find((l) => l.startsWith('DESCRIPTION:'))).toBe(
      `DESCRIPTION:Free clinic with Coach Donna 8:00 am to 9:00 am.\\nPractice & registration 9:00 am to 10:30 am.\\nRacing starts right after.\\nSingle point.\\n\\nNew riders: come to the free clinic\\, then race the same day. Your first single point race is free\\, and loaner bikes and helmets are free at practice\\, races and clinics. Wear long sleeves\\, long pants and closed-toed shoes every time you ride\\, for safety. They're required at races and other sanctioned events. Gloves are recommended\\, not required: they help avoid hand injuries in a fall.\\n\\nTrack status and schedule: ${SITE}`,
    )
  })

  it("leads with the race's name, and says its points and what entry costs", () => {
    const [event] = events(
      raceCalendar(
        [{ ...RACE, name: 'Gold Cup', fee: 35, points: RacePoints.TRIPLE }],
        SITE,
        STAMP,
      ),
    )
    expect(event).toContain('SUMMARY:Gold Cup at Oak Mountain BMX')
    expect(event.find((l) => l.startsWith('DESCRIPTION:'))).toBe(
      `DESCRIPTION:Practice & registration 9:00 am to 10:30 am.\\nRacing starts right after.\\nTriple points.\\nEntry $35.\\n\\nTrack status and schedule: ${SITE}`,
    )
    const [free] = events(raceCalendar([{ ...RACE, fee: 0 }], SITE, STAMP))
    expect(free.find((l) => l.startsWith('DESCRIPTION:'))).toContain(
      'Free entry.',
    )
  })

  it('names a makeup race as one, saying which race it makes up (D42)', () => {
    const [event] = events(
      raceCalendar([{ ...RACE, makeupFor: '2026-12-12' }], SITE, STAMP),
    )
    expect(event).toContain('SUMMARY:Makeup race at Oak Mountain BMX')
    expect(event.find((l) => l.startsWith('DESCRIPTION:'))).toContain(
      'DESCRIPTION:Makeup for the race on Saturday\\, December 12.\\nPractice',
    )
  })

  it('has every race, each its own event', () => {
    const later = { ...RACE, date: '2027-01-09' }
    const found = events(raceCalendar([RACE, later], SITE, STAMP))
    expect(found.map((e) => e.find((l) => l.startsWith('UID:')))).toEqual([
      'UID:race-2026-12-19@bmxtrackstatus.com',
      'UID:race-2027-01-09@bmxtrackstatus.com',
    ])
  })

  it('folds long lines at 75 bytes', () => {
    const calendar = raceCalendar([WITH_CLINIC], SITE, STAMP)
    for (const line of calendar.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    }
  })

  it('folds by bytes, never splitting a character', () => {
    const long = `https://bmxtrackstatus.com/${'é'.repeat(80)}`
    const calendar = raceCalendar([WITH_CLINIC], long, STAMP)
    for (const line of calendar.split('\r\n')) {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75)
    }
    expect(lines(calendar)).toContain(`URL:${long}/schedule`)
  })

  it('keeps one ID per race, whichever address served it', () => {
    const [event] = events(
      raceCalendar([RACE], 'https://www.bmxtrackstatus.com', STAMP),
    )
    expect(event).toContain('UID:race-2026-12-19@bmxtrackstatus.com')
  })

  it('names a single race by its date', () => {
    expect(raceCalendarPath('2026-12-19')).toBe('/calendar/2026-12-19.ics')
    // Read back by the Worker the same way it's written.
    expect(raceCalendarDate(raceCalendarPath('2026-12-19'))).toBe('2026-12-19')
    for (const path of [
      '/calendar.ics',
      '/calendar/next.ics',
      '/calendar/2026-12-19.ics/x',
      '/calendar/2026-12-19',
    ])
      expect(raceCalendarDate(path), path).toBeNull()
  })
})
