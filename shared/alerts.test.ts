import { describe, expect, it } from 'vitest'
import {
  ALERT_TOPICS,
  AlertTopic,
  PushProblem,
  practiceAlert,
  practiceTakenBackAlert,
  pushAddress,
  raceChangeAlert,
  raceDayAlert,
  raceDayReminderTime,
  subscriptionProblem,
  trackAlert,
} from './alerts'
import { toBase64Url } from './base64url'
import { RacePoints } from './races'
import { RaceState, TrackStatus, type Race, ClinicKind } from './track'
import { newClinic } from './clinics'

const RACE: Race = {
  date: '2026-12-19',
  practiceStart: '09:00',
  practiceEnd: '10:30',
  clinics: [],
  name: null,
  fee: 10,
  points: RacePoints.SINGLE,
  state: RaceState.ON,
  postponedTo: null,
  makeupFor: null,
}

describe('alert wording', () => {
  it('says when the track closes and opens', () => {
    expect(trackAlert(TrackStatus.CLOSED_WET)).toEqual({
      title: 'The track is closed',
      body: "It's wet. You'll get another alert when it opens.",
      url: '/',
      tag: 'track',
    })
    expect(trackAlert(TrackStatus.CLOSED_TRACK_WORK).body).toBe(
      "It's closed for track work. You'll get another alert when it opens.",
    )
    expect(trackAlert(TrackStatus.OPEN)).toMatchObject({
      title: 'The track is open',
      body: 'Come ride!',
    })
  })

  it('says whether practice is on', () => {
    const practice = { date: '2026-12-15', start: '17:00', end: '19:00' }
    expect(
      practiceAlert({ ...practice, isOn: true }, TrackStatus.OPEN),
    ).toEqual({
      title: 'Practice is on tonight',
      body: '5:00 pm to 7:00 pm. See you at the track!',
      url: '/',
      tag: 'practice-2026-12-15',
    })
    expect(
      practiceAlert({ ...practice, isOn: false }, TrackStatus.OPEN),
    ).toMatchObject({
      title: 'No practice tonight',
      body: 'The track is still open for riding.',
    })
  })

  it('counts a track never given a status as open', () => {
    expect(
      practiceAlert(
        { date: '2026-12-15', start: '17:00', end: '19:00', isOn: false },
        null,
      ).body,
    ).toBe('The track is still open for riding.')
  })

  // "No practice" with the track closed said it was open for riding (user,
  // 2026-12-22).
  it('says the track is closed, and why, when there is no practice and it is', () => {
    const practice = { date: '2026-12-22', start: '17:00', end: '19:00' }
    expect(
      practiceAlert({ ...practice, isOn: false }, TrackStatus.CLOSED_WET),
    ).toMatchObject({
      title: 'No practice tonight',
      body: "The track is closed. It's wet.",
    })
    expect(
      practiceAlert(
        { ...practice, isOn: false },
        TrackStatus.CLOSED_TRACK_WORK,
      ),
    ).toMatchObject({
      body: "The track is closed. It's closed for track work.",
    })
  })

  it('says when a practice announcement is taken back', () => {
    expect(practiceTakenBackAlert('2026-12-15')).toEqual({
      title: 'Practice update',
      body: 'The earlier practice alert was taken back. Check the site before you come.',
      url: '/',
      tag: 'practice-2026-12-15',
    })
  })

  it('says when a race is off, moved, or back on', () => {
    expect(raceChangeAlert({ ...RACE, state: RaceState.CANCELLED })).toEqual({
      title: 'Race cancelled',
      body: 'The race on Sat, Dec 19 is cancelled.',
      url: '/schedule',
      tag: 'race-2026-12-19',
    })
    expect(
      raceChangeAlert({
        ...RACE,
        name: 'Gold Cup',
        state: RaceState.POSTPONED,
        postponedTo: '2027-01-09',
      }),
    ).toMatchObject({
      title: 'Race postponed',
      body: 'The Gold Cup on Sat, Dec 19 is postponed to Sat, Jan 9.',
    })
    expect(raceChangeAlert({ ...RACE, state: RaceState.POSTPONED }).body).toBe(
      'The race on Sat, Dec 19 is postponed. New date to come.',
    )
    expect(raceChangeAlert(RACE)).toMatchObject({
      title: 'Race back on',
      body: 'The race on Sat, Dec 19 is back on.',
    })
  })

  it('reminds riders on the morning of a race', () => {
    expect(
      raceDayAlert({
        ...RACE,
        name: 'Gold Cup',
        clinics: [newClinic(ClinicKind.CLINIC, '08:00', '09:00')],
      }),
    ).toEqual({
      title: 'Race day: Gold Cup',
      body: 'Free clinic 8:00 am to 9:00 am. Practice & registration 9:00 am to 10:30 am.',
      url: '/',
      tag: 'race-day-2026-12-19',
    })
    expect(raceDayAlert(RACE).title).toBe('Race day today!')
  })

  it('gives the clinics their times on the morning of a race, as fits (D54)', () => {
    expect(
      raceDayAlert({
        ...RACE,
        clinics: [
          newClinic(ClinicKind.STRIDER, '07:30', '08:00'),
          { ...newClinic(ClinicKind.CLINIC, '08:00', '09:00'), coach: null },
        ],
      }).body,
    ).toBe(
      'Free clinics from 7:30 am. Practice & registration 9:00 am to 10:30 am.',
    )
    // One too long to list says when it starts.
    expect(
      raceDayAlert({
        ...RACE,
        practiceStart: '08:00',
        clinics: [newClinic(ClinicKind.STRIDER, '07:30', '08:00')],
      }).body,
    ).toBe(
      'Free strider clinic from 7:30 am. Practice & registration 8:00 am to 10:30 am.',
    )
  })

  it('says a makeup is a makeup, in every race alert (user, 2026-12-15; D42)', () => {
    const makeup = { ...RACE, date: '2027-01-09', makeupFor: '2026-12-19' }
    expect(raceDayAlert(makeup)).toMatchObject({
      title: 'Makeup race today!',
      body: 'Makeup for Sat, Dec 19. Practice & registration 9:00 am to 10:30 am.',
    })
    expect(raceDayAlert({ ...makeup, name: 'Gold Cup' }).title).toBe(
      'Race day: Gold Cup makeup',
    )
    expect(
      raceChangeAlert({ ...makeup, state: RaceState.CANCELLED }),
    ).toMatchObject({
      title: 'Makeup race cancelled',
      body: 'The makeup race on Sat, Jan 9 is cancelled.',
    })
    expect(
      raceChangeAlert({
        ...makeup,
        name: 'Gold Cup',
        state: RaceState.POSTPONED,
      }).body,
    ).toBe('The Gold Cup makeup on Sat, Jan 9 is postponed. New date to come.')
    expect(raceChangeAlert(makeup).title).toBe('Makeup race back on')
  })

  it('reminds 3 hours before practice & registration, never before 7:30 am', () => {
    const at = (practiceStart: string) =>
      raceDayReminderTime({ ...RACE, practiceStart })
    expect(at('09:00')).toBe('07:30')
    expect(at('10:30')).toBe('07:30')
    expect(at('10:31')).toBe('07:31')
    expect(at('12:00')).toBe('09:00')
    expect(at('17:00')).toBe('14:00')
    expect(at('01:00')).toBe('07:30')
  })
})

describe('a subscription from a browser', () => {
  const key = toBase64Url(
    Uint8Array.from({ length: 65 }, (_, i) => (i ? i : 4)),
  )
  const auth = toBase64Url(new Uint8Array(16).fill(7))
  const good = {
    endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
    keys: { p256dh: key, auth },
    topics: [AlertTopic.TRACK, AlertTopic.RACE_DAY],
  }

  it('lists the six topics, in order, the fence alerts only for riders who tick them', () => {
    expect(ALERT_TOPICS.map((t) => t.topic)).toEqual([
      AlertTopic.TRACK,
      AlertTopic.PRACTICE,
      AlertTopic.RACES,
      AlertTopic.RACE_DAY,
      AlertTopic.WHATS_NEW,
      AlertTopic.FENCE,
    ])
    expect(ALERT_TOPICS.filter((t) => t.optIn).map((t) => t.topic)).toEqual([
      AlertTopic.FENCE,
    ])
  })

  it("accepts each browser's push service", () => {
    for (const endpoint of [
      good.endpoint,
      'https://web.push.apple.com/QGuQ',
      'https://updates.push.services.mozilla.com/wpush/v2/gAAA',
      'https://wns2-by3p.notify.windows.com/w/?token=BQYAAA',
    ]) {
      expect(subscriptionProblem({ ...good, endpoint })).toBeNull()
    }
    expect(subscriptionProblem({ ...good, topics: [] })).toBeNull()
  })

  it('never sends anywhere else', () => {
    for (const endpoint of [
      'https://example.com/fcm.googleapis.com',
      'https://fcm.googleapis.com.example.com/x',
      'https://evilpush.apple.com.example.com/x',
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://notpush.apple.com/x',
      // Nothing but a plain address: no sign-in part, no fragment.
      'https://user:pass@fcm.googleapis.com/fcm/send/abc',
      'https://user@fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com/fcm/send/abc#x',
      'https://fcm.googleapis.com:8443/fcm/send/abc',
      'not a url',
      `https://fcm.googleapis.com/${'a'.repeat(2048)}`,
    ]) {
      expect(subscriptionProblem({ ...good, endpoint })).toBe(
        PushProblem.SERVICE,
      )
    }
  })

  it('keeps each address in one form', () => {
    expect(pushAddress('https://FCM.googleapis.com:443/fcm/send/abc')).toBe(
      'https://fcm.googleapis.com/fcm/send/abc',
    )
    expect(pushAddress('not a url')).toBe('not a url')
  })

  it('needs the browser keys and known topics', () => {
    for (const keys of [
      undefined,
      { p256dh: key },
      { p256dh: auth, auth },
      { p256dh: key, auth: key },
      { p256dh: '***', auth },
    ]) {
      expect(subscriptionProblem({ ...good, keys })).toBe(
        PushProblem.SUBSCRIPTION,
      )
    }
    for (const topics of [
      undefined,
      ['weather'],
      'track',
      ['track', 'track'],
    ]) {
      expect(subscriptionProblem({ ...good, topics })).toBe(PushProblem.TOPICS)
    }
  })
})
