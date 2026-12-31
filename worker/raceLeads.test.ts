import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  CREW_PATH,
  RACE_LEADS_PATH,
  RaceLeadProblem,
  raceLeadPath,
} from '../shared/crew'
import { ADMIN_API, ADMIN_PATH } from '../shared/adminApp'
import { noLeadAlert } from '../shared/adminAlerts'
import { AdminAlertTopic, AlertTag, leadTopic } from '../shared/alerts'
import { Header } from '../shared/http'
import { ADMIN_ALERTS_PATH } from '../shared/weatherCheck'
import { RaceState } from '../shared/track'
import { handle, type Env } from './api'
import { ACCESS_HEADER, type KeysFor } from './auth'
import { queueNoLeadAlert } from './raceLeads'
import { fakeD1, migration } from './testing/fakeD1'
import { fakeBrowserKeys, fakeSiteKey } from './testing/push'
import { AUD, TEAM, fakeAccess } from './testing/access'

const SITE = 'https://track.example.org'
const MIGRATION = '0047_no_lead_alert.sql'
const NOW = new Date('2026-12-30T18:00:00Z')
const OPERATOR = 'operator@example.com'
const CHRIS = 'chris@example.com'
const DANA = 'dana@example.com'
const ANNE = 'anne@example.com'

let sign: (email: string) => Promise<string>
let keysFor: KeysFor
let env: Env
let ids: Record<string, number>
/** The time the site is called at. */
let now: Date
let siteKey: string

beforeAll(async () => {
  ;({ sign, keysFor } = await fakeAccess())
  siteKey = await fakeSiteKey()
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

const setLead = (date: string, leadId: number | null, as = CHRIS) =>
  staff('POST', raceLeadPath(date), { leadId }, as)

describe('admins hear a race has no race lead (user, 2026-12-31)', () => {
  beforeEach(() => {
    env.VAPID_KEY = siteKey
  })

  /** The admin alerts about races with no lead, waiting or sent. */
  const noLeadAlerts = async () =>
    (
      await env.DB.prepare(
        `SELECT tag, topic, message, send_after FROM push_alert
         WHERE topic = ? ORDER BY id`,
      )
        .bind(AdminAlertTopic.NO_LEAD)
        .all<{ tag: string; message: string; send_after: string }>()
    ).results.map((row) => ({
      tag: row.tag,
      sendAfter: row.send_after,
      ...JSON.parse(row.message),
    }))
  const expected = (date: string, daysOff: number, sendAfter: Date) => ({
    ...noLeadAlert(date, daysOff),
    url: ADMIN_PATH,
    tag: AlertTag.noLead(date),
    sendAfter: sendAfter.toISOString(),
  })
  const after = (at: Date, minutes: number) =>
    new Date(at.getTime() + minutes * 60_000)

  it('at once when a race 4 days off or closer loses its lead, after the wait an undo needs', async () => {
    await setLead('2027-03-06', ids[CHRIS])
    // 9 am, 2 days before.
    now = new Date('2027-03-04T15:00:00Z')
    await setLead('2027-03-06', null)
    expect(await noLeadAlerts()).toEqual([
      expected('2027-03-06', 2, after(now, 2)),
    ])
    // Given one again in time: nothing to say.
    await setLead('2027-03-06', ids[DANA])
    expect(await noLeadAlerts()).toEqual([])
    // Another lead instead isn't news.
    await setLead('2027-03-06', ids[CHRIS])
    expect(await noLeadAlerts()).toEqual([])
    // Taking none off a race with none isn't either.
    await setLead('2027-03-06', null)
    await env.DB.prepare('DELETE FROM push_alert').run()
    await setLead('2027-03-06', null)
    expect(await noLeadAlerts()).toEqual([])
  })

  it('at once 4 days before, but not 5', async () => {
    await setLead('2027-03-06', ids[CHRIS])
    await setLead('2027-03-20', ids[CHRIS])
    // 9 am, March 2: March 6 is 4 days off, March 20 further.
    now = new Date('2027-03-02T15:00:00Z')
    await setLead('2027-03-20', null)
    expect(await noLeadAlerts()).toEqual([])
    await setLead('2027-03-06', null)
    expect(await noLeadAlerts()).toEqual([
      expected('2027-03-06', 4, after(now, 2)),
    ])
    // A day earlier, it would have been 5 days off.
    await env.DB.prepare('DELETE FROM push_alert').run()
    await setLead('2027-03-06', ids[CHRIS])
    now = new Date('2027-03-01T15:00:00Z')
    await env.DB.prepare('DELETE FROM push_alert').run()
    await setLead('2027-03-06', null)
    expect(await noLeadAlerts()).toEqual([])
  })

  it('at 10 am 4 days before, once, a race that still has none', async () => {
    await setLead('2027-03-20', ids[DANA])
    const nineAm = new Date('2027-03-02T15:59:00Z')
    await queueNoLeadAlert(env, nineAm)
    expect(await noLeadAlerts()).toEqual([])
    const tenAm = new Date('2027-03-02T16:00:00Z')
    await queueNoLeadAlert(env, tenAm)
    await queueNoLeadAlert(env, after(tenAm, 1))
    expect(await noLeadAlerts()).toEqual([expected('2027-03-06', 4, tenAm)])
    // March 20 has a lead; a lead who can't lead races any more doesn't count.
    await env.DB.prepare('UPDATE person SET role = NULL WHERE email = ?')
      .bind(DANA)
      .run()
    const tenAmBefore20th = new Date('2027-03-16T15:00:00Z')
    await queueNoLeadAlert(env, tenAmBefore20th)
    expect((await noLeadAlerts()).map((alert) => alert.tag)).toEqual([
      AlertTag.noLead('2027-03-06'),
      AlertTag.noLead('2027-03-20'),
    ])
  })

  it('never when a race is given a lead, and the 10 am one waiting goes', async () => {
    // 9 am, 2 days before a race with none: picking a lead isn't news.
    now = new Date('2027-03-04T15:00:00Z')
    await setLead('2027-03-06', ids[CHRIS])
    expect(await noLeadAlerts()).toEqual([])
    // Nor after the 10 am alert went.
    await setLead('2027-03-06', null)
    await env.DB.prepare('DELETE FROM push_alert').run()
    await queueNoLeadAlert(env, new Date('2027-03-02T16:00:00Z'))
    await env.DB.prepare(
      "UPDATE push_alert SET sent_to = 'x', is_done = 1",
    ).run()
    await setLead('2027-03-06', ids[DANA])
    expect((await noLeadAlerts()).map((alert) => alert.title)).toEqual([
      noLeadAlert('2027-03-06', 4).title,
    ])
    // And one still waiting isn't sent.
    await setLead('2027-03-06', null)
    await env.DB.prepare('DELETE FROM push_alert').run()
    await queueNoLeadAlert(env, new Date('2027-03-02T16:00:00Z'))
    await setLead('2027-03-06', ids[DANA])
    expect(await noLeadAlerts()).toEqual([])
  })

  it('not for a race that has a lead, or is off', async () => {
    await setLead('2027-03-06', ids[CHRIS])
    await queueNoLeadAlert(env, new Date('2027-03-02T16:00:00Z'))
    // March 13 is cancelled.
    await queueNoLeadAlert(env, new Date('2027-03-09T16:00:00Z'))
    expect(await noLeadAlerts()).toEqual([])
  })
})

describe('race leads for every race (PLAN item 19)', () => {
  it("lists the races on from today, with who can lead them and who's signed in", async () => {
    const got = await json(staff('GET', RACE_LEADS_PATH))
    expect(got.you).toBe(ids[CHRIS])
    expect(got.races).toEqual([
      { date: '2027-03-06', name: null, leadId: null },
      { date: '2027-03-20', name: null, leadId: null },
    ])
    // Leads, admins and the operator, by name; not an old operator's name.
    expect(got.leads).toEqual([
      { id: ids[ANNE], name: 'Anne B.' },
      { id: ids[CHRIS], name: 'Chris T.' },
      { id: ids[DANA], name: 'Dana W.' },
      { id: ids[OPERATOR], name: 'Mark M.' },
    ])
  })

  it('lets a lead pick their own race, then any race, even one with a lead', async () => {
    await setLead('2027-03-06', ids[CHRIS])
    await setLead('2027-03-20', ids[DANA], DANA)
    const { races } = await json(setLead('2027-03-20', ids[CHRIS]))
    expect(races.map((r: { leadId: number }) => r.leadId)).toEqual([
      ids[CHRIS],
      ids[CHRIS],
    ])
    // Volunteers see who leads it.
    const season = await json(
      handle(new Request(SITE + CREW_PATH), env, { now: () => NOW, keysFor }),
    )
    expect(season.races[1].lead).toBe('Chris T.')
  })

  it('takes a lead off a race', async () => {
    await setLead('2027-03-06', ids[DANA])
    const { races } = await json(setLead('2027-03-06', null))
    expect(races[0].leadId).toBeNull()
    const kept = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM race_lead',
    ).first()
    expect(kept).toEqual({ n: 0 })
  })

  it('lets the operator and admins set leads too', async () => {
    expect((await setLead('2027-03-06', ids[OPERATOR], OPERATOR)).status).toBe(
      200,
    )
    expect((await setLead('2027-03-20', ids[DANA], ANNE)).status).toBe(200)
  })

  it("won't make a lead of someone who can't lead races", async () => {
    for (const leadId of [
      ids['old@example.com'],
      999,
      'chris',
      1.5,
      String(ids[CHRIS]),
      undefined,
    ]) {
      const response = await setLead('2027-03-06', leadId as number)
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: RaceLeadProblem.NO_LEAD })
    }
    expect(
      await env.DB.prepare('SELECT COUNT(*) AS n FROM race_lead').first(),
    ).toEqual({ n: 0 })
  })

  it("won't set a lead for a race that's past, off or not on the schedule", async () => {
    for (const date of ['2026-12-20', '2027-03-13', '2027-04-03']) {
      const response = await setLead(date, ids[CHRIS])
      expect(response.status).toBe(404)
      expect(await response.json()).toEqual({ error: RaceLeadProblem.NO_RACE })
    }
  })

  it('counts the operator signed in on a dev server as the operator', async () => {
    const dev: Env = { DB: env.DB, DEV_ADMIN_EMAIL: 'me@localhost' }
    const { id } = (await env.DB.prepare(
      `INSERT INTO person (email, name, role, created_at)
       VALUES ('me@localhost', 'Me M.', NULL, '') RETURNING id`,
    ).first<{ id: number }>())!
    const got = await json(
      handle(new Request('http://localhost' + RACE_LEADS_PATH), dev, {
        now: () => NOW,
        keysFor,
      }),
    )
    expect(got.you).toBe(id)
    expect(got.leads).toContainEqual({ id, name: 'Me M.' })
  })

  it('counts a dev sign-in email as the operator only on a dev server', async () => {
    // As if DEV_ADMIN_EMAIL were ever set on the live site by mistake.
    const live: Env = { ...env, DEV_ADMIN_EMAIL: 'me@localhost' }
    const { id } = (await env.DB.prepare(
      `INSERT INTO person (email, name, role, created_at)
       VALUES ('me@localhost', 'Me M.', NULL, '') RETURNING id`,
    ).first<{ id: number }>())!
    await env.DB.prepare(
      `INSERT INTO race_lead (race_date, person_id, set_at) VALUES ('2027-03-06', ?, '')`,
    )
      .bind(id)
      .run()
    const leads = await json(
      handle(
        new Request(SITE + RACE_LEADS_PATH, {
          headers: { [ACCESS_HEADER]: await sign(OPERATOR) },
        }),
        live,
        { now: () => NOW, keysFor },
      ),
    )
    expect(leads.leads.map((lead: { id: number }) => lead.id)).not.toContain(id)
    expect(leads.races[0].leadId).toBeNull()
    const season = await json(
      handle(new Request(SITE + CREW_PATH), live, { now: () => NOW, keysFor }),
    )
    expect(season.races[0].lead).toBeNull()
  })

  it('shows the season on a dev server with no dev sign-in set', async () => {
    const res = await handle(
      new Request('http://localhost' + CREW_PATH),
      { DB: env.DB },
      { now: () => NOW, keysFor },
    )
    expect(res.status).toBe(200)
  })

  it("doesn't show a former operator as a race's lead, anywhere", async () => {
    await env.DB.prepare(
      `INSERT INTO race_lead (race_date, person_id, set_at) VALUES ('2027-03-06', ?, '')`,
    )
      .bind(ids['old@example.com'])
      .run()
    const { races } = await json(staff('GET', RACE_LEADS_PATH))
    expect(races[0].leadId).toBeNull()
    const season = await json(
      handle(new Request(SITE + CREW_PATH), env, { now: () => NOW, keysFor }),
    )
    expect(season.races[0].lead).toBeNull()
  })

  it('lets a race lead reach only the race leads, not an address past them', async () => {
    for (const path of [
      `${raceLeadPath('2027-03-06')}/x`,
      `${RACE_LEADS_PATH}x`,
      `${ADMIN_API}/x${RACE_LEADS_PATH.slice(ADMIN_API.length)}`,
    ]) {
      expect((await staff('GET', path)).status).toBe(403)
    }
    expect((await staff('GET', raceLeadPath('2027-03-06'))).status).toBe(405)
    expect((await staff('POST', RACE_LEADS_PATH, {})).status).toBe(405)
  })

  it('is for staff only', async () => {
    const response = await handle(new Request(SITE + RACE_LEADS_PATH), env, {
      now: () => NOW,
      keysFor,
    })
    expect(response.status).toBe(403)
  })
})

describe("a race lead's bell (user, 2026-12-31)", () => {
  const PHONE = 'https://fcm.googleapis.com/fcm/send/chris-phone'
  const bell = async (topics: string[], as = CHRIS) =>
    staff(
      'POST',
      ADMIN_ALERTS_PATH,
      { endpoint: PHONE, keys: await fakeBrowserKeys(), topics },
      as,
    )
  const stored = async () =>
    (
      await env.DB.prepare(
        'SELECT topic FROM push_topic WHERE endpoint = ? ORDER BY topic',
      )
        .bind(PHONE)
        .all<{ topic: string }>()
    ).results.map((row) => row.topic)
  const { WEATHER, DROP_OUTS } = AdminAlertTopic

  it('turns on the one choice a race lead has: their own races', async () => {
    const response = await bell([DROP_OUTS])
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ on: true, topics: [DROP_OUTS] })
    expect(await stored()).toEqual([`lead-${ids[CHRIS]}`])
    expect(await json(bell([]))).toEqual({ on: false, topics: [] })
    expect(await stored()).toEqual([])
  })

  it("won't give a race lead the admins' alerts", async () => {
    expect((await bell([WEATHER])).status).toBe(400)
    expect(await stored()).toEqual([])
  })

  it('gives an admin both, as they lead races too', async () => {
    expect(await json(bell([WEATHER, DROP_OUTS], ANNE))).toEqual({
      on: true,
      topics: [WEATHER, DROP_OUTS],
    })
    expect(await stored()).toEqual([WEATHER, `lead-${ids[ANNE]}`])
  })

  it("leaves an admin's phone theirs, for their alerts to stop with them", async () => {
    await bell([WEATHER], ANNE)
    await bell([DROP_OUTS])
    const owner = await env.DB.prepare(
      'SELECT email FROM admin_subscriber WHERE endpoint = ?',
    )
      .bind(PHONE)
      .first<{ email: string }>()
    expect(owner?.email).toBe(ANNE)
    expect(await stored()).toEqual([WEATHER, `lead-${ids[CHRIS]}`])
  })

  it("doesn't make a phone a race lead's on opening the bell", async () => {
    await bell([DROP_OUTS])
    const opened = await staff('POST', ADMIN_ALERTS_PATH, {
      endpoint: PHONE,
      keys: await fakeBrowserKeys(),
    })
    expect(await opened.json()).toEqual({ on: true, topics: [DROP_OUTS] })
    const { results } = await env.DB.prepare(
      'SELECT email FROM admin_subscriber',
    ).all()
    expect(results).toEqual([])
  })
})

describe('The migration (0047)', () => {
  it("gives phones with the weather check's admin alerts the no race lead alert too", async () => {
    const db = fakeD1({ before: MIGRATION })
    await db
      .prepare(
        `INSERT INTO push_subscription (endpoint, p256dh, auth, created_at)
         VALUES ('a', 'k', 'x', '2026-12-01'), ('b', 'k', 'x', '2026-12-01')`,
      )
      .run()
    await db
      .prepare(
        "INSERT INTO push_topic (topic, endpoint) VALUES ('admin', 'a'), ('admin-feedback', 'b')",
      )
      .run()
    db.exec(migration(MIGRATION))
    const { results } = await db
      .prepare(
        'SELECT topic, endpoint FROM push_topic ORDER BY endpoint, topic',
      )
      .all()
    expect(results).toEqual([
      { topic: 'admin', endpoint: 'a' },
      { topic: AdminAlertTopic.NO_LEAD, endpoint: 'a' },
      { topic: 'admin-feedback', endpoint: 'b' },
    ])
  })
})

describe('The migration (0048)', () => {
  it("gives each person's phones with admin alerts their own races' drop-outs too", async () => {
    const before = '0048_drop_out_alert.sql'
    const db = fakeD1({ before })
    await db
      .prepare(
        `INSERT INTO push_subscription (endpoint, p256dh, auth, created_at)
         VALUES ('a', 'k', 'x', '2026-12-01'), ('b', 'k', 'x', '2026-12-01'),
           ('c', 'k', 'x', '2026-12-01')`,
      )
      .run()
    const anne = await db
      .prepare(
        `INSERT INTO person (email, name, role, created_at)
         VALUES ('anne@example.com', 'Anne B.', 'admin', '') RETURNING id`,
      )
      .first<{ id: number }>()
    // Anne's phone; one an admin turned on without a name; one without
    // the weather check's.
    await db
      .prepare(
        `INSERT INTO admin_subscriber (endpoint, email) VALUES
           ('a', 'anne@example.com'), ('b', 'nobody@example.com'),
           ('c', 'anne@example.com')`,
      )
      .run()
    await db
      .prepare(
        "INSERT INTO push_topic (topic, endpoint) VALUES ('admin', 'a'), ('admin', 'b'), ('admin-feedback', 'c')",
      )
      .run()
    db.exec(migration(before))
    const { results } = await db
      .prepare(
        'SELECT topic, endpoint FROM push_topic ORDER BY endpoint, topic',
      )
      .all()
    expect(results).toEqual([
      { topic: 'admin', endpoint: 'a' },
      { topic: leadTopic(anne!.id), endpoint: 'a' },
      { topic: 'admin', endpoint: 'b' },
      { topic: 'admin-feedback', endpoint: 'c' },
    ])
  })
})
