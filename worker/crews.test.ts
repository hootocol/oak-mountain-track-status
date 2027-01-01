import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  CREWS_PATH,
  CrewJobProblem,
  crewJobPath,
  crewLevel,
  volunteerTopic,
  type Job,
} from '../shared/crew'
import { CrewAnswer, CrewReminder } from '../shared/crewReminders'
import { Header } from '../shared/http'
import { RaceState } from '../shared/track'
import { handle, type Env } from './api'
import { ACCESS_HEADER, type KeysFor } from './auth'
import { fakeD1 } from './testing/fakeD1'
import { AUD, TEAM, fakeAccess } from './testing/access'
import { fakeSiteKey } from './testing/push'
import { crewPlacedAlert } from '../shared/crewAlerts'
import { CHANGE_KIND, crewAlertTag, PLACED_KIND } from './crewAlerts'

const SITE = 'https://track.example.org'
const NOW = new Date('2026-12-30T18:00:00Z')
const OPERATOR = 'operator@example.com'
const CHRIS = 'chris@example.com'
const DANA = 'dana@example.com'
const ANNE = 'anne@example.com'

let sign: (email: string) => Promise<string>
let keysFor: KeysFor
let env: Env
let ids: Record<string, number>
let vols: Record<string, number>
/** The time the site is called at. */
let now: Date

let SITE_KEY: string

beforeAll(async () => {
  ;({ sign, keysFor } = await fakeAccess())
  SITE_KEY = await fakeSiteKey()
})

beforeEach(async () => {
  now = NOW
  env = {
    DB: fakeD1(),
    ACCESS_TEAM_DOMAIN: TEAM,
    ACCESS_AUD: AUD,
    ADMIN_EMAILS: OPERATOR,
  }
  for (const [date, state] of [
    ['2026-12-20', RaceState.ON],
    ['2027-03-06', RaceState.ON],
    ['2027-03-13', RaceState.CANCELLED],
    ['2027-03-20', RaceState.ON],
  ]) {
    await env.DB.prepare(
      `INSERT INTO race (race_date, practice_start, practice_end, state)
       VALUES (?, '18:00', '19:00', ?)`,
    )
      .bind(date, state)
      .run()
  }
  ids = {}
  vols = {}
  for (const [email, name, role] of [
    [CHRIS, 'Chris T.', 'lead'],
    [DANA, 'Dana W.', 'lead'],
    [ANNE, 'Anne B.', 'admin'],
    [OPERATOR, 'Mark M.', null],
    ['old@example.com', 'Old O.', null],
  ] as [string, string, string | null][]) {
    const row = await env.DB.prepare(
      `INSERT INTO person (email, name, role, created_at) VALUES (?, ?, ?, '')
       RETURNING id`,
    )
      .bind(email, name, role)
      .first<{ id: number }>()
    ids[email] = row!.id
  }
  for (const [date, email] of [
    ['2027-03-06', CHRIS],
    ['2027-03-20', DANA],
  ]) {
    await env.DB.prepare(
      `INSERT INTO race_lead (race_date, person_id, set_at) VALUES (?, ?, '')`,
    )
      .bind(date, ids[email])
      .run()
  }
  for (const [first, last, state, likes] of [
    ['Kim', 'Lee', 'approved', ['announcer']],
    ['Pat', "O'Neil", 'new', []],
    ['Den', 'Ied', 'denied', []],
  ] as [string, string, string, Job[]][]) {
    const row = await env.DB.prepare(
      `INSERT INTO volunteer
         (token_hash, first_name, last_name, phone, show_name, likes, state, created_at)
       VALUES (?, ?, ?, ?, 1, ?, ?, '2026-12-01') RETURNING id`,
    )
      .bind(
        first,
        first,
        last,
        `205555010${Object.keys(vols).length}`,
        JSON.stringify(likes),
        state,
      )
      .first<{ id: number }>()
    vols[first] = row!.id
  }
  for (const [date, who, job, at] of [
    ['2026-12-20', 'Kim', null, '1'],
    ['2027-03-06', 'Kim', null, '2'],
    ['2027-03-06', 'Pat', 'registration', '3'],
    ['2027-03-06', 'Den', null, '4'],
    ['2027-03-13', 'Kim', null, '5'],
    ['2027-03-20', 'Kim', 'announcer', '6'],
  ] as [string, string, Job | null, string][]) {
    await env.DB.prepare(
      `INSERT INTO crew (race_date, volunteer_id, job, created_at) VALUES (?, ?, ?, ?)`,
    )
      .bind(date, vols[who], job, at)
      .run()
  }
})

async function staff(
  method: string,
  path: string,
  body?: unknown,
  as = CHRIS,
): Promise<Response> {
  const headers: Record<string, string> = { [ACCESS_HEADER]: await sign(as) }
  const init: RequestInit = { method, headers }
  if (body !== undefined) {
    init.body = JSON.stringify(body)
    headers[Header.CONTENT_TYPE] = 'application/json'
    headers.Origin = SITE
  }
  return handle(new Request(SITE + path, init), env, {
    now: () => now,
    keysFor,
  })
}

// Test reads of the API's replies, checked by the assertions themselves.
// oxlint-disable-next-line typescript/no-explicit-any
async function json(response: Response | Promise<Response>): Promise<any> {
  return (await response).json()
}

const setJob = (date: string, who: number, job: unknown, as = CHRIS) =>
  staff('POST', crewJobPath(date, who), { job }, as)

const jobOf = async (date: string, who: number) =>
  (
    await env.DB.prepare(
      'SELECT job FROM crew WHERE race_date = ? AND volunteer_id = ?',
    )
      .bind(date, who)
      .first<{ job: string | null }>()
  )?.job

const KIM = () => ({
  id: vols.Kim,
  firstName: 'Kim',
  lastName: 'Lee',
  phone: '2055550100',
  likes: ['announcer'],
})

// Race leads change volunteers on every race, as admins do (user,
// 2027-01-01: "They have the authority to make changes to volunteers on all
// races and manage all volunteers").
describe('putting volunteers on races and taking them off (user, 2027-01-01)', () => {
  const putOn = (date: string, who: number, as = CHRIS) =>
    staff('PUT', crewJobPath(date, who), {}, as)
  const takeOff = (date: string, who: number, as = CHRIS) =>
    staff('DELETE', crewJobPath(date, who), {}, as)
  const onCrew = async (date: string) =>
    (
      await env.DB.prepare(
        'SELECT volunteer_id FROM crew WHERE race_date = ? ORDER BY volunteer_id',
      )
        .bind(date)
        .all<{ volunteer_id: number }>()
    ).results.map((row) => row.volunteer_id)
  const queued = async () =>
    (
      await env.DB.prepare(
        'SELECT tag, topic, message FROM push_alert ORDER BY id',
      ).all<{ tag: string; topic: string; message: string }>()
    ).results.map((row) => ({ ...row, message: JSON.parse(row.message) }))

  it("lets a race lead put a volunteer on any race, even one they don't lead", async () => {
    const reply = await putOn('2027-03-20', vols.Pat)
    expect(reply.status).toBe(200)
    const { races } = await json(reply)
    const race = races.find((r: { date: string }) => r.date === '2027-03-20')
    const pat = race.crew.find((m: { id: number }) => m.id === vols.Pat)
    expect(pat).toMatchObject({ job: null, answer: null })
    expect(race.crew).toHaveLength(2)
    // Again changes nothing.
    expect((await putOn('2027-03-20', vols.Pat, ANNE)).status).toBe(200)
    expect(await onCrew('2027-03-20')).toEqual([vols.Kim, vols.Pat])
  })

  it('takes a volunteer off a race, and only that race', async () => {
    const reply = await takeOff('2027-03-20', vols.Kim, DANA)
    expect(reply.status).toBe(200)
    expect(await onCrew('2027-03-20')).toEqual([])
    expect(await onCrew('2027-03-06')).toContain(vols.Kim)
  })

  it("puts no one on a race that isn't on or is over, nor a denied or unknown volunteer", async () => {
    for (const [date, who] of [
      ['2027-03-13', vols.Pat],
      ['2026-12-20', vols.Pat],
      ['2027-04-01', vols.Pat],
      ['2027-03-20', vols.Den],
      ['2027-03-20', vols.Kim + 99],
    ] as [string, number][]) {
      const response = await putOn(date, who)
      expect(response.status).toBe(404)
    }
    expect(await onCrew('2027-03-20')).toEqual([vols.Kim])
    expect(await onCrew('2027-03-13')).toEqual([vols.Kim])
  })

  it("takes no one off a race that's over, or one they aren't on", async () => {
    for (const [date, who] of [
      ['2026-12-20', vols.Kim],
      ['2027-03-20', vols.Pat],
    ] as [string, number][]) {
      const response = await takeOff(date, who)
      expect(response.status).toBe(404)
      expect(await response.json()).toEqual({ error: CrewJobProblem.NO_CREW })
    }
    expect(await onCrew('2026-12-20')).toEqual([vols.Kim])
  })

  // The volunteer is told, as a race lead or admin made the change (user,
  // 2027-01-01: "Alert their phone").
  it('tells the volunteer, by name of whoever did it', async () => {
    env.VAPID_KEY = SITE_KEY
    await putOn('2027-03-20', vols.Pat)
    await takeOff('2027-03-06', vols.Kim, OPERATOR)
    expect(await queued()).toEqual([
      {
        tag: crewAlertTag('2027-03-20', PLACED_KIND, vols.Pat),
        topic: volunteerTopic(vols.Pat),
        message: crewPlacedAlert('2027-03-20', 'Chris T.', true),
      },
      {
        tag: crewAlertTag('2027-03-06', PLACED_KIND, vols.Kim),
        topic: volunteerTopic(vols.Kim),
        message: crewPlacedAlert('2027-03-06', 'Mark M.', false),
      },
    ])
    expect(crewPlacedAlert('2027-03-20', 'Chris T.', true)).toMatchObject({
      title: 'On a race crew: Sat, Mar 20',
      body: "Chris T. put you on this race's crew. Tap if you can't make it.",
    })
    expect(crewPlacedAlert('2027-03-06', 'Mark M.', false).body).toBe(
      "Mark M. took you off this race's crew. Tap to see your races.",
    )
  })

  it('tells them nothing when the change is undone before it goes, or changes nothing', async () => {
    env.VAPID_KEY = SITE_KEY
    await putOn('2027-03-20', vols.Pat)
    await takeOff('2027-03-20', vols.Pat)
    await putOn('2027-03-06', vols.Kim)
    expect(await queued()).toEqual([])
  })

  it("takes back that race's alerts not yet sent to one taken off it", async () => {
    env.VAPID_KEY = SITE_KEY
    const waiting = [
      ['2027-03-20', vols.Kim],
      ['2027-03-06', vols.Kim],
      ['2027-03-20', vols.Pat],
    ] as const
    for (const [date, who] of waiting) {
      await env.DB.prepare(
        `INSERT INTO push_alert (tag, topic, was, message, send_after)
         VALUES (?, ?, '', '{}', ?)`,
      )
        .bind(
          crewAlertTag(date, CrewReminder.AHEAD, who),
          volunteerTopic(who),
          NOW.toISOString(),
        )
        .run()
    }
    // A change to the race stays: putting her back wouldn't queue it again.
    await env.DB.prepare(
      `INSERT INTO push_alert (tag, topic, was, message, send_after)
       VALUES (?, ?, '', '{}', ?)`,
    )
      .bind(
        crewAlertTag('2027-03-20', CHANGE_KIND, vols.Kim),
        volunteerTopic(vols.Kim),
        NOW.toISOString(),
      )
      .run()
    await takeOff('2027-03-20', vols.Kim)
    expect((await queued()).map((alert) => alert.tag)).toEqual([
      crewAlertTag('2027-03-06', CrewReminder.AHEAD, vols.Kim),
      crewAlertTag('2027-03-20', CrewReminder.AHEAD, vols.Pat),
      crewAlertTag('2027-03-20', CHANGE_KIND, vols.Kim),
      crewAlertTag('2027-03-20', PLACED_KIND, vols.Kim),
    ])
  })

  it('names the track staff for someone with no name', async () => {
    env.VAPID_KEY = SITE_KEY
    await env.DB.prepare('DELETE FROM person WHERE email = ?')
      .bind(OPERATOR)
      .run()
    await putOn('2027-03-20', vols.Pat, OPERATOR)
    const [{ message }] = await queued()
    expect(message.body).toMatch(/^Track staff put you on/)
  })

  it('is for staff only', async () => {
    const response = await handle(
      new Request(SITE + crewJobPath('2027-03-20', vols.Pat), {
        method: 'PUT',
        headers: { Origin: SITE },
      }),
      env,
      { now: () => now, keysFor },
    )
    expect(response.status).toBe(403)
    expect(await onCrew('2027-03-20')).toEqual([vols.Kim])
  })
})

describe("a race lead's crews (PLAN item 19)", () => {
  it('shows a race lead every race on from today, with full names and numbers (user, 2026-12-31: "Race leads should see all races")', async () => {
    // Kim gets the site's reminders; Pat doesn't, so the lead calls.
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO push_subscription (endpoint, p256dh, auth, created_at)
         VALUES ('https://fcm.googleapis.com/fcm/send/kim', 'k', 'a', '')`,
      ),
      env.DB.prepare(
        `INSERT INTO push_topic (topic, endpoint)
         VALUES (?, 'https://fcm.googleapis.com/fcm/send/kim')`,
      ).bind(volunteerTopic(vols.Kim)),
    ])
    const { races } = await json(staff('GET', CREWS_PATH))
    expect(
      races.map((r: { date: string; yours: boolean }) => [r.date, r.yours]),
    ).toEqual([
      ['2027-03-06', true],
      ['2027-03-20', false],
    ])
    expect(races[0]).toEqual({
      date: '2027-03-06',
      name: null,
      registration: '18:00',
      lead: 'Chris T.',
      yours: true,
      // A denied volunteer isn't crew.
      crew: [
        {
          ...KIM(),
          job: null,
          isNew: false,
          reminders: true,
          answer: null,
        },
        {
          id: vols.Pat,
          firstName: 'Pat',
          lastName: "O'Neil",
          phone: '2055550101',
          likes: [],
          job: 'registration',
          isNew: true,
          reminders: false,
          answer: null,
        },
      ],
      asked: false,
      ...crewLevel([null, 'registration']),
    })
  })

  it('shows each answer to "Still coming?", and who hasn\'t answered from 5 pm the evening before (user, 2026-12-31)', async () => {
    await env.DB.prepare(
      'UPDATE crew SET answer = ? WHERE race_date = ? AND volunteer_id = ?',
    )
      .bind(CrewAnswer.NO, '2027-03-06', vols.Pat)
      .run()
    // 4:59 pm the evening before.
    now = new Date('2027-03-05T22:59:00Z')
    let [race] = (await json(staff('GET', CREWS_PATH))).races
    expect(race.asked).toBe(false)
    expect(race.crew.map((m: { answer: string | null }) => m.answer)).toEqual([
      null,
      CrewAnswer.NO,
    ])
    // Can't make it: still on the lead's list, not counted, the job open.
    expect(race).toMatchObject(crewLevel([null]))
    now = new Date('2027-03-05T23:00:00Z')
    ;[race] = (await json(staff('GET', CREWS_PATH))).races
    expect(race.asked).toBe(true)
  })

  it('shows a race lead who leads no race every race all the same', async () => {
    await env.DB.prepare('DELETE FROM race_lead').run()
    const { races } = await json(staff('GET', CREWS_PATH))
    expect(
      races.map((r: { date: string; yours: boolean; lead: string | null }) => [
        r.date,
        r.yours,
        r.lead,
      ]),
    ).toEqual([
      ['2027-03-06', false, null],
      ['2027-03-20', false, null],
    ])
    expect(races[1].crew).toHaveLength(1)
  })

  it('shows admins and the operator every race on from today', async () => {
    for (const as of [ANNE, OPERATOR]) {
      const got = await json(staff('GET', CREWS_PATH, undefined, as))
      expect(
        got.races.map((r: { date: string; yours: boolean; lead: string }) => [
          r.date,
          r.yours,
          r.lead,
        ]),
      ).toEqual([
        ['2027-03-06', false, 'Chris T.'],
        ['2027-03-20', false, 'Dana W.'],
      ])
      expect(got.races[1].crew).toEqual([
        {
          ...KIM(),
          job: 'announcer',
          isNew: false,
          reminders: false,
          answer: null,
        },
      ])
    }
  })

  it('lets a race lead give their crew jobs, or wherever needed', async () => {
    const got = await json(setJob('2027-03-06', vols.Kim, 'announcer'))
    expect(await jobOf('2027-03-06', vols.Kim)).toBe('announcer')
    expect(got.races[0].crew[0].job).toBe('announcer')
    expect(got.races[0].open).toEqual(
      crewLevel(['announcer', 'registration']).open,
    )
    await setJob('2027-03-06', vols.Kim, null)
    expect(await jobOf('2027-03-06', vols.Kim)).toBeNull()
  })

  it('lets a race lead give jobs on any race, as admins and the operator do (user, 2026-12-31: "See, call and give jobs")', async () => {
    const got = await json(setJob('2027-03-20', vols.Kim, 'gate'))
    expect(await jobOf('2027-03-20', vols.Kim)).toBe('gate')
    expect(got.races[1].crew[0].job).toBe('gate')
    for (const [as, job] of [
      [ANNE, 'grill'],
      [OPERATOR, 'staging'],
    ] as const) {
      expect((await setJob('2027-03-20', vols.Kim, job, as)).status).toBe(200)
      expect(await jobOf('2027-03-20', vols.Kim)).toBe(job)
    }
  })

  it("refuses a job that isn't one", async () => {
    for (const job of ['chef', 1, undefined, 'Announcing']) {
      const res = await setJob('2027-03-06', vols.Pat, job)
      expect(res.status).toBe(400)
      expect((await json(res)).error).toBe(CrewJobProblem.NO_JOB)
    }
    expect(await jobOf('2027-03-06', vols.Pat)).toBe('registration')
  })

  it("refuses someone not on a race's crew that's on from today, to a race lead as to the operator", async () => {
    for (const as of [OPERATOR, CHRIS])
      for (const [date, who] of [
        ['2027-03-06', vols.Den], // denied
        ['2027-03-20', vols.Pat], // not signed up
        ['2026-12-20', vols.Kim], // past
        ['2027-03-13', vols.Kim], // cancelled
        ['2027-04-03', vols.Kim], // not a race
      ] as [string, number][]) {
        const res = await setJob(date, who, 'gate', as)
        expect(res.status).toBe(404)
        expect((await json(res)).error).toBe(CrewJobProblem.NO_CREW)
      }
    expect(await jobOf('2026-12-20', vols.Kim)).toBeNull()
    expect(await jobOf('2027-03-13', vols.Kim)).toBeNull()
  })

  it('lets a race lead reach only the crews, not an address past them', async () => {
    for (const path of [
      `${crewJobPath('2027-03-06', vols.Kim)}/x`,
      `${CREWS_PATH}x`,
      `${CREWS_PATH}/2027-03-06`,
    ]) {
      expect((await staff('GET', path)).status).toBe(403)
    }
    expect(
      (await staff('GET', crewJobPath('2027-03-06', vols.Kim))).status,
    ).toBe(405)
    expect((await staff('POST', CREWS_PATH, {})).status).toBe(405)
  })

  it("drops a race whose lead can't lead races any more", async () => {
    await env.DB.prepare(
      `UPDATE race_lead SET person_id = ? WHERE race_date = '2027-03-06'`,
    )
      .bind(ids['old@example.com'])
      .run()
    const got = await json(staff('GET', CREWS_PATH, undefined, ANNE))
    expect(got.races[0].lead).toBeNull()
    expect(got.races[0].crew).toHaveLength(2)
  })

  it('is for staff only', async () => {
    const res = await handle(new Request(SITE + CREWS_PATH), env, {
      now: () => NOW,
      keysFor,
    })
    expect(res.status).toBe(403)
  })
})
