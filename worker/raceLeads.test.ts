import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  CREW_PATH,
  RACE_LEADS_PATH,
  RaceLeadProblem,
  raceLeadPath,
} from '../shared/crew'
import { ADMIN_API } from '../shared/adminApp'
import { Header } from '../shared/http'
import { RaceState } from '../shared/track'
import { handle, type Env } from './api'
import { ACCESS_HEADER, type KeysFor } from './auth'
import { fakeD1 } from './testing/fakeD1'
import { AUD, TEAM, fakeAccess } from './testing/access'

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

beforeAll(async () => {
  ;({ sign, keysFor } = await fakeAccess())
})

beforeEach(async () => {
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
    now: () => NOW,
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
