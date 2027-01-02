import { describe, expect, it, vi } from 'vitest'
import {
  ALERT_BODY_MAX,
  ALERT_TITLE_MAX,
  characterCount,
  fenceAlert,
  fittedMessage,
  fenceTestAlert,
  practiceAlert,
  practiceTakenBackAlert,
  raceChangeAlert,
  raceDayAlert,
  releaseAlert,
  trackAlert,
  type Alert,
} from './alerts'
import {
  AdminAlertWords,
  feedbackAlert,
  motoPersonAlert,
  motoSiteAlert,
  weatherAheadAlert,
  wetNoticeAlert,
  weatherTodayAlert,
  dropOutAlert,
  noLeadAlert,
} from './adminAlerts'
import { crewChangeAlert, makeupOffAlert } from './crewAlerts'
import { CrewReminder, crewReminderAlert } from './crewReminders'
import { MAX_NAME, RacePoints } from './races'
import { RELEASES } from './releases'
import { RaceState, TrackStatus, type Race, ClinicKind } from './track'
import { newClinic } from './clinics'

/**
 * Every alert reads whole on a phone's lock screen (user, 2026-12-31: "The
 * alerts that I get even now are too tall and get cut off and you can't
 * see the rest of them so you don't know what they're about"): a tap
 * sometimes doesn't open the app, and then the alert is lost. Each is
 * checked with the longest words it can really carry.
 */

/**
 * A race with the longest name the race form takes (MAX_NAME), from USA
 * BMX's own wording, and the longest times.
 */
const LONGEST_NAME =
  'Gold Cup Qualifier - qualify for the Gold Cup Finals'.padEnd(MAX_NAME, '!')
const RACE: Race = {
  date: '2027-09-29',
  practiceStart: '10:30',
  practiceEnd: '11:45',
  clinics: [newClinic(ClinicKind.CLINIC, '10:30', '11:45')],
  name: LONGEST_NAME,
  fee: 10,
  points: RacePoints.TRIPLE,
  state: RaceState.ON,
  postponedTo: null,
  makeupFor: null,
}
const MAKEUP: Race = { ...RACE, name: null, makeupFor: '2027-09-22' }
const NAMED_MAKEUP: Race = { ...MAKEUP, name: RACE.name }
const LOCAL: Race = { ...RACE, name: null }

/** What a lock screen shows of an alert. */
type Shown = Pick<Alert, 'title' | 'body'>

const LONG_CAMERA = 'Starting hill, north side by the pump track gate, new'

const ALERTS: [string, Shown][] = [
  ...RACES_BY_STATE(),
  ['race day', raceDayAlert(RACE)],
  [
    'race day with both clinics',
    raceDayAlert({
      ...RACE,
      clinics: [
        newClinic(ClinicKind.STRIDER, '10:30', '11:45'),
        newClinic(ClinicKind.CLINIC, '10:30', '11:45'),
      ],
    }),
  ],
  ['makeup race day', raceDayAlert(MAKEUP)],
  ['named makeup race day', raceDayAlert(NAMED_MAKEUP)],
  ['local race day', raceDayAlert(LOCAL)],
  // The longest weekday and month: Wednesday, September 29.
  ...Object.values(CrewReminder).map((kind): [string, Alert] => [
    `volunteer reminder, ${kind}`,
    crewReminderAlert(kind, { date: RACE.date, practiceStart: '10:30' }),
  ]),
  ...Object.values(RaceState).map((state): [string, Alert] => [
    `volunteers' race ${state}`,
    crewChangeAlert({ date: RACE.date, state, postponedTo: '2027-12-29' }),
  ]),
  ['makeup off', makeupOffAlert(RACE.date)],
  ['no race lead', noLeadAlert(RACE.date, 4)],
  [
    'drop-out',
    dropOutAlert('Bartholomew-Alexander Montgomery-Whitfield', RACE.date, 12),
  ],
  ['track open', trackAlert(TrackStatus.OPEN)],
  ['track wet', trackAlert(TrackStatus.CLOSED_WET)],
  ['track work', trackAlert(TrackStatus.CLOSED_TRACK_WORK)],
  ...[true, false].flatMap((isOn): [string, Alert][] =>
    [TrackStatus.OPEN, TrackStatus.CLOSED_TRACK_WORK].map((status) => [
      `practice ${isOn ? 'on' : 'off'}, ${status}`,
      practiceAlert(
        { date: '2027-09-29', start: '17:00', end: '19:30', isOn },
        status,
      ),
    ]),
  ),
  ['practice taken back', practiceTakenBackAlert('2027-09-29')],
  [
    'fence',
    fenceAlert({
      id: 'clip',
      // A camera is named in Blink, by anyone, any length.
      camera: LONG_CAMERA,
      recordedAt: '2027-09-29T04:45:00Z',
      isNightly: true,
    }),
  ],
  [
    'fence, track closed',
    fenceAlert({
      id: 'clip',
      camera: LONG_CAMERA,
      recordedAt: '2027-09-29T15:45:00Z',
      isNightly: false,
    }),
  ],
  [
    'fence test',
    fenceTestAlert({
      id: 'clip',
      camera: LONG_CAMERA,
      recordedAt: '2027-09-29T04:45:00Z',
    }),
  ],
  [
    'newest release',
    releaseAlert(RELEASES.find((release) => release.newThings) ?? RELEASES[0]),
  ],
  ['weather: may be wet', weatherTodayAlert('close')],
  ['weather: may be dry', weatherTodayAlert('reopen')],
  [
    'weather: tomorrow',
    weatherAheadAlert(
      {
        date: '2027-01-03',
        chance: 'unsure',
        why: '',
        cause: 'wet',
        brief: 'wet from 12.34 in of rain',
      },
      true,
    )!,
  ],
  [
    'weather: riders told it may be wet',
    wetNoticeAlert({ inches: 12.34, fromHour: 11, barelyDries: true }),
  ],
  [
    'weather: riders told it may be wet overnight',
    wetNoticeAlert({ inches: 12.34, fromHour: 23, barelyDries: true }),
  ],
  ['Blink', AdminAlertWords.BLINK],
  ['Moto: one person', motoPersonAlert(19, 20)],
  ['Moto: the site', motoSiteAlert(1499, 1500)],
  ['feedback', feedbackAlert('word '.repeat(80))],
  ['feedback just too long', feedbackAlert('x'.repeat(ALERT_BODY_MAX + 1))],
]

function RACES_BY_STATE(): [string, Shown][] {
  return [RACE, MAKEUP, NAMED_MAKEUP, LOCAL].flatMap(
    (race): [string, Alert][] => [
      ['race back on', raceChangeAlert(race)],
      [
        'race cancelled',
        raceChangeAlert({ ...race, state: RaceState.CANCELLED }),
      ],
      [
        'race postponed',
        raceChangeAlert({ ...race, state: RaceState.POSTPONED }),
      ],
      [
        'race postponed to a date',
        raceChangeAlert({
          ...race,
          state: RaceState.POSTPONED,
          postponedTo: '2027-11-24',
        }),
      ],
    ],
  )
}

describe('every alert reads whole on a lock screen (user, 2026-12-31)', () => {
  it("keeps to a lock screen's room: a title of one line, about two under it", () => {
    expect([ALERT_TITLE_MAX, ALERT_BODY_MAX]).toEqual([40, 80])
  })

  it('shortens a long name to fit, keeping what the alert says around it', () => {
    expect(raceDayAlert(NAMED_MAKEUP).title).toMatch(
      /^Race day: Gold Cup Qualifier .*… makeup$/,
    )
    expect(
      raceChangeAlert({
        ...RACE,
        state: RaceState.POSTPONED,
        postponedTo: '2027-11-24',
      }).body,
    ).toMatch(
      /^The Gold Cup Qualifier .*… on Wed, Sep 29 is postponed to Wed, Nov 24\.$/,
    )
    expect(
      fenceAlert({
        id: 'clip',
        camera: LONG_CAMERA,
        recordedAt: '2027-09-29T04:45:00Z',
        isNightly: true,
      }).body,
    ).toMatch(
      /^Starting hill, .*… camera, 11:45 pm, after hours\. Tap to watch\.$/,
    )
  })

  it('leaves a name whole when it fits', () => {
    expect(raceDayAlert({ ...RACE, name: 'Gold Cup' }).title).toBe(
      'Race day: Gold Cup',
    )
    // Right at the limit, too.
    const fits = 'x'.repeat(ALERT_TITLE_MAX - 'Race day: '.length)
    expect(raceDayAlert({ ...RACE, name: fits }).title).toBe(
      `Race day: ${fits}`,
    )
  })

  it('says which race a makeup makes up, when there is room (D42)', () => {
    expect(raceDayAlert({ ...MAKEUP, clinics: [] }).body).toBe(
      'Makeup for Wed, Sep 22. Practice & registration 10:30 am to 11:45 am.',
    )
  })

  it("keeps a clinic's time over which race a makeup makes up, when both don't fit (D42)", () => {
    expect(raceDayAlert(MAKEUP)).toMatchObject({
      title: 'Makeup race today!',
      body: 'Free clinic 10:30 am to 11:45 am. Practice & registration 10:30 am to 11:45 am.',
    })
  })

  it('counts and cuts an emoji as one character, however it is made', () => {
    const family = '👨‍👩‍👧‍👦'
    const flag = '🇺🇸'
    expect(characterCount(`${family}${flag}ok`)).toBe(4)
    expect(feedbackAlert(family.repeat(100)).body).toBe(
      `${family.repeat(ALERT_BODY_MAX - 1)}…`,
    )
  })

  it('loads, and still counts, in a browser without Intl.Segmenter (review, 2026-12-31)', async () => {
    // The rider site imports this file: building the counter as it loads
    // would stop the whole site in an older Safari or Firefox.
    const real = Intl.Segmenter
    const set = (value: unknown) =>
      Object.defineProperty(Intl, 'Segmenter', {
        value,
        configurable: true,
        writable: true,
      })
    try {
      set(undefined)
      vi.resetModules()
      const fresh = await import('./alerts')
      expect(fresh.characterCount('abc')).toBe(3)
      expect(fresh.clipped('abcdef', 3)).toBe('ab…')
    } finally {
      set(real)
      vi.resetModules()
    }
  })

  it('leaves a queued message that is not an alert as it is', () => {
    for (const message of ['[1,2]', '"hi"', 'not json', 'null'])
      expect(fittedMessage(message)).toBe(message)
  })

  it('says "A camera" for a camera with no name', () => {
    expect(
      fenceAlert({
        id: 'clip',
        camera: ' ',
        recordedAt: '2027-09-29T04:45:00Z',
        isNightly: true,
      }).body,
    ).toBe('A camera, 11:45 pm, after hours. Tap to watch.')
  })

  it('cuts feedback only when it is longer than that', () => {
    const fits = 'x'.repeat(ALERT_BODY_MAX)
    expect(feedbackAlert(fits).body).toBe(fits)
  })

  it.each(ALERTS)('%s', (_, alert) => {
    // Counted as a person sees them, as the cuts count.
    expect(characterCount(alert.title), alert.title).toBeLessThanOrEqual(
      ALERT_TITLE_MAX,
    )
    expect(characterCount(alert.body), alert.body).toBeLessThanOrEqual(
      ALERT_BODY_MAX,
    )
    expect(alert.title.trim()).not.toBe('')
  })
})
