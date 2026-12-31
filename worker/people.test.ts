import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ADMIN_PATH } from '../shared/adminApp'
import { noLeadAlert } from '../shared/adminAlerts'
import {
  AdminAlertTopic,
  AlertTag,
  AlertTopic,
  PushPath,
  leadTopic,
} from '../shared/alerts'
import { AdminPath } from '../shared/apiPaths'
import { ADMIN_ALERTS_PATH } from '../shared/weatherCheck'
import { MEDIA_PATH } from '../shared/media'
import {
  MY_NAME_PATH,
  PEOPLE_PATH,
  PeopleProblem,
  StaffRole,
  personPath,
} from '../shared/people'
import { TrackStatus } from '../shared/track'
import { handle, type Env } from './api'
import { ACCESS_HEADER, type KeysFor } from './auth'
import { ApiProblem } from './routes/http'
import { fakeD1 } from './testing/fakeD1'
import { fakeBrowserKeys, fakeSiteKey } from './testing/push'
import { AUD, TEAM, fakeAccess } from './testing/access'

const SITE = 'https://track.example.org'
// Noon at the track on Wednesday, December 30, 2026.
const NOW = new Date('2026-12-30T18:00:00Z')
const OPERATOR = 'operator@example.com'

let sign: (email: string) => Promise<string>
let keysFor: KeysFor
let env: Env

beforeAll(async () => {
  ;({ sign, keysFor } = await fakeAccess())
  KEYS = await fakeBrowserKeys()
  SITE_KEY = await fakeSiteKey()
})

/** A phone's alert keys, as a browser gives them. */
let KEYS: { p256dh: string; auth: string }
/** The site's alert key, for the tests that queue alerts. */
let SITE_KEY: string
const PHONE = 'https://fcm.googleapis.com/fcm/send/sams-phone'

beforeEach(() => {
  env = {
    DB: fakeD1(),
    ACCESS_TEAM_DOMAIN: TEAM,
    ACCESS_AUD: AUD,
    ADMIN_EMAILS: OPERATOR,
  }
})

/** A request signed in as `as`, the operator by default. */
async function call(
  method: string,
  path: string,
  body?: unknown,
  as = OPERATOR,
): Promise<Response> {
  const headers: Record<string, string> = { [ACCESS_HEADER]: await sign(as) }
  const init: RequestInit = { method, headers }
  if (body !== undefined) {
    init.body = JSON.stringify(body)
    headers['Content-Type'] = 'application/json'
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

const CHRIS = { name: 'Chris T.', email: 'chris@example.com', role: 'lead' }
const SAM = { name: 'Sam K.', email: 'sam@example.com', role: 'admin' }

async function addChrisAndSam(): Promise<{ chris: number; sam: number }> {
  await call('POST', PEOPLE_PATH, CHRIS)
  const { people } = await json(call('POST', PEOPLE_PATH, SAM))
  const id = (email: string) =>
    people.find((p: { email: string }) => p.email === email).id
  return { chris: id(CHRIS.email), sam: id(SAM.email) }
}

/** A race on `date`, led by person `id`. */
async function raceLedBy(date: string, id: number) {
  await env.DB.prepare(
    `INSERT INTO race (race_date, practice_start, practice_end) VALUES (?, '17:00', '18:00')`,
  )
    .bind(date)
    .run()
  await env.DB.prepare(
    'INSERT INTO race_lead (race_date, person_id, set_at) VALUES (?, ?, ?)',
  )
    .bind(date, id, NOW.toISOString())
    .run()
}

describe('the People list, for the operator (PLAN item 20)', () => {
  it('starts with nobody but the operator', async () => {
    expect(await json(call('GET', PEOPLE_PATH))).toEqual({
      you: { email: OPERATOR, name: null },
      others: [],
      people: [],
    })
  })

  it('adds a race lead and an admin, by name', async () => {
    await addChrisAndSam()
    const { people } = await json(call('GET', PEOPLE_PATH))
    expect(people).toEqual([
      { id: expect.any(Number), ...CHRIS, races: 0 },
      { id: expect.any(Number), ...SAM, races: 0 },
    ])
  })

  it('takes an email in any case as the same person', async () => {
    await call('POST', PEOPLE_PATH, CHRIS)
    const again = await call('POST', PEOPLE_PATH, {
      ...CHRIS,
      email: 'Chris@Example.COM',
    })
    expect(again.status).toBe(409)
    expect(await again.json()).toEqual({ error: PeopleProblem.TAKEN })
  })

  it("won't add the operator, who's always an admin", async () => {
    const response = await call('POST', PEOPLE_PATH, {
      ...CHRIS,
      email: 'Operator@example.com',
    })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: PeopleProblem.OWNER })
    expect((await json(call('GET', PEOPLE_PATH))).people).toEqual([])
  })

  it('says what is wrong with a person it turns away', async () => {
    const response = await call('POST', PEOPLE_PATH, {
      ...CHRIS,
      role: 'owner',
    })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: PeopleProblem.ROLE })
  })

  it('changes a name, an email and a role', async () => {
    const { chris } = await addChrisAndSam()
    const { people } = await json(
      call('POST', personPath(chris), {
        name: 'Chris Tee',
        email: 'ct@example.com',
        role: 'admin',
      }),
    )
    expect(people[0]).toEqual({
      id: chris,
      name: 'Chris Tee',
      email: 'ct@example.com',
      role: 'admin',
      races: 0,
    })
  })

  it("won't change someone to another person's email or the operator's", async () => {
    const { chris } = await addChrisAndSam()
    const taken = await call('POST', personPath(chris), {
      ...CHRIS,
      email: SAM.email,
    })
    expect(taken.status).toBe(409)
    const owner = await call('POST', personPath(chris), {
      ...CHRIS,
      email: OPERATOR,
    })
    expect(owner.status).toBe(400)
    expect(await owner.json()).toEqual({ error: PeopleProblem.OWNER })
  })

  it("won't change someone to an old operator's email, kept for their name", async () => {
    const { chris } = await addChrisAndSam()
    await call('POST', MY_NAME_PATH, { name: 'Marsh M.' })
    env.ADMIN_EMAILS = 'new@example.com'
    const response = await call(
      'POST',
      personPath(chris),
      { ...CHRIS, email: OPERATOR },
      'new@example.com',
    )
    expect(response.status).toBe(409)
    expect(await response.json()).toEqual({ error: PeopleProblem.TAKEN })
  })

  it('says so for someone not on the list', async () => {
    for (const [method, body] of [
      ['POST', CHRIS],
      ['DELETE', undefined],
    ] as const) {
      const response = await call(method, personPath(99), body)
      expect(response.status).toBe(404)
      expect(await response.json()).toEqual({ error: PeopleProblem.NO_PERSON })
    }
  })

  it('counts the races each person leads from today on', async () => {
    const { chris } = await addChrisAndSam()
    await raceLedBy('2026-12-20', chris)
    await raceLedBy('2026-12-30', chris)
    await raceLedBy('2027-03-06', chris)
    // A race cancelled keeps its lead, but isn't one they're leading.
    await raceLedBy('2027-03-13', chris)
    await env.DB.prepare(
      `UPDATE race SET state = 'cancelled' WHERE race_date = '2027-03-13'`,
    ).run()
    const { people } = await json(call('GET', PEOPLE_PATH))
    expect(people.find((p: { id: number }) => p.id === chris).races).toBe(2)
  })

  it('removes someone, and the races they led lose their lead', async () => {
    const { chris, sam } = await addChrisAndSam()
    await raceLedBy('2027-03-06', chris)
    const { people } = await json(call('DELETE', personPath(chris)))
    expect(people.map((p: { id: number }) => p.id)).toEqual([sam])
    expect(
      await env.DB.prepare('SELECT COUNT(*) AS n FROM race_lead').first(),
    ).toEqual({ n: 0 })
  })

  it('tells admins at once when a race in the next 4 days loses its lead (user, 2026-12-31)', async () => {
    env.VAPID_KEY = SITE_KEY
    const { chris } = await addChrisAndSam()
    await raceLedBy('2027-01-02', chris)
    await raceLedBy('2027-01-09', chris)
    // Nor a race that's past, or that's off.
    await raceLedBy('2026-12-27', chris)
    await raceLedBy('2027-01-01', chris)
    await env.DB.prepare(
      `UPDATE race SET state = 'cancelled' WHERE race_date = '2027-01-01'`,
    ).run()
    await call('DELETE', personPath(chris))
    const { results } = await env.DB.prepare(
      'SELECT tag, topic, message FROM push_alert',
    ).all<{ tag: string; topic: string; message: string }>()
    // January 2 is 3 days off; January 9 is further.
    expect(results).toEqual([
      {
        tag: AlertTag.noLead('2027-01-02'),
        topic: AdminAlertTopic.NO_LEAD,
        message: JSON.stringify({
          ...noLeadAlert('2027-01-02', 3),
          url: ADMIN_PATH,
          tag: AlertTag.noLead('2027-01-02'),
        }),
      },
    ])
  })

  it("keeps the operator's own name, off the list", async () => {
    const reply = await json(call('POST', MY_NAME_PATH, { name: ' Marsh M. ' }))
    expect(reply).toEqual({
      you: { email: OPERATOR, name: 'Marsh M.' },
      others: [],
      people: [],
    })
    const bad = await call('POST', MY_NAME_PATH, { name: '' })
    expect(bad.status).toBe(400)
    expect(await bad.json()).toEqual({ error: PeopleProblem.NAME })
  })
})

describe('more than one person who can change the list (user, 2026-12-31)', () => {
  const PAT = 'pat@example.com'
  beforeEach(() => {
    env.ADMIN_EMAILS = `${OPERATOR}, Pat@Example.com`
  })

  it('shows each the others, by name once they give one, off the list', async () => {
    await addChrisAndSam()
    let list = await json(call('GET', PEOPLE_PATH))
    expect(list.others).toEqual([{ email: PAT, name: null }])
    expect(list.people.map((p: { email: string }) => p.email)).toEqual([
      CHRIS.email,
      SAM.email,
    ])
    await call('POST', MY_NAME_PATH, { name: 'Pat M.' }, PAT)
    list = await json(call('GET', PEOPLE_PATH))
    expect(list.others).toEqual([{ email: PAT, name: 'Pat M.' }])
    // And Pat sees the operator the same way.
    const pats = await json(call('GET', PEOPLE_PATH, undefined, PAT))
    expect(pats.you).toEqual({ email: PAT, name: 'Pat M.' })
    expect(pats.others).toEqual([{ email: OPERATOR, name: null }])
  })

  it('says one of them can already change the list, by name or email', async () => {
    const add = () =>
      call('POST', PEOPLE_PATH, { ...CHRIS, email: 'PAT@example.com' })
    let response = await add()
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({
      error: PeopleProblem.canAlready(PAT),
    })
    await call('POST', MY_NAME_PATH, { name: 'Pat M.' }, PAT)
    expect(await json(add())).toEqual({
      error: PeopleProblem.canAlready('Pat M.'),
    })
    expect(PeopleProblem.canAlready('Pat M.')).toBe(
      "Pat M. can already change this list: they're always an admin.",
    )
    // Changing someone to Pat's email: the same.
    const { chris } = await addChrisAndSam()
    expect(
      await json(call('POST', personPath(chris), { ...CHRIS, email: PAT })),
    ).toEqual({ error: PeopleProblem.canAlready('Pat M.') })
    // Your own email still says it's yours.
    expect(
      await json(call('POST', PEOPLE_PATH, { ...CHRIS, email: OPERATOR })),
    ).toEqual({ error: PeopleProblem.OWNER })
  })

  it('knows you in any case, from the email you sign in with', async () => {
    const response = await call(
      'GET',
      PEOPLE_PATH,
      undefined,
      'Operator@Example.COM',
    )
    expect((await json(response)).others).toEqual([{ email: PAT, name: null }])
    expect(
      await json(
        call(
          'POST',
          PEOPLE_PATH,
          { ...CHRIS, email: OPERATOR },
          'Operator@Example.COM',
        ),
      ),
    ).toEqual({ error: PeopleProblem.OWNER })
  })

  it('shows one with a role kept from the list once, on their card', async () => {
    // On the People list before going on ADMIN_EMAILS.
    env.ADMIN_EMAILS = OPERATOR
    await call('POST', PEOPLE_PATH, { ...SAM, email: PAT })
    env.ADMIN_EMAILS = `${OPERATOR}, ${PAT}`
    const list = await json(call('GET', PEOPLE_PATH))
    expect(list.others).toEqual([{ email: PAT, name: SAM.name }])
    expect(list.people).toEqual([])
  })

  it("turns away an admin who isn't one of them, in plain words", async () => {
    await addChrisAndSam()
    const response = await call('GET', PEOPLE_PATH, undefined, SAM.email)
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ error: PeopleProblem.OWNER_ONLY })
    expect(PeopleProblem.OWNER_ONLY).toBe(
      'Only someone who can change this list can do that.',
    )
  })
})

describe('admin alerts on a phone of someone taken off (PLAN item 20)', () => {
  /** Sam's phone: admin alerts, their races' drop-outs, and a rider's. */
  async function samsPhone() {
    const { sam } = await addChrisAndSam()
    await handle(
      new Request(SITE + PushPath.SUBSCRIPTION, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: SITE },
        body: JSON.stringify({
          endpoint: PHONE,
          keys: KEYS,
          topics: [AlertTopic.TRACK],
        }),
      }),
      env,
      { now: () => NOW, keysFor },
    )
    const on = await call(
      'POST',
      ADMIN_ALERTS_PATH,
      {
        endpoint: PHONE,
        keys: KEYS,
        topics: [AdminAlertTopic.WEATHER, AdminAlertTopic.DROP_OUTS],
      },
      SAM.email,
    )
    expect(await on.json()).toMatchObject({ on: true })
    return sam
  }
  const topics = async () =>
    (
      await env.DB.prepare(
        'SELECT topic FROM push_topic WHERE endpoint = ? ORDER BY topic',
      )
        .bind(PHONE)
        .all<{ topic: string }>()
    ).results.map((r) => r.topic)

  it('stops them when they are removed, their own alerts kept', async () => {
    const sam = await samsPhone()
    expect(await topics()).toEqual([
      AdminAlertTopic.WEATHER,
      leadTopic(sam),
      AlertTopic.TRACK,
    ])
    // One for them still waiting goes too: the next added may get their id.
    await env.DB.prepare(
      `INSERT INTO push_alert (tag, topic, was, message, send_after)
       VALUES ('drop-out', ?, '', '{}', '')`,
    )
      .bind(leadTopic(sam))
      .run()
    await call('DELETE', personPath(sam))
    expect(await topics()).toEqual([AlertTopic.TRACK])
    expect(
      await env.DB.prepare('SELECT COUNT(*) AS n FROM push_alert').first(),
    ).toEqual({ n: 0 })
  })

  it("keeps only their races' drop-outs when they become a race lead", async () => {
    const sam = await samsPhone()
    await call('POST', personPath(sam), { ...SAM, role: 'lead' })
    expect(await topics()).toEqual([leadTopic(sam), AlertTopic.TRACK])
  })

  it('stops them when their email changes', async () => {
    const sam = await samsPhone()
    await call('POST', personPath(sam), { ...SAM, email: 'sam2@example.com' })
    expect(await topics()).toEqual([AlertTopic.TRACK])
  })

  it('keeps them for a change of name only', async () => {
    const sam = await samsPhone()
    await call('POST', personPath(sam), { ...SAM, name: 'Sam Kay' })
    expect(await topics()).toEqual([
      AdminAlertTopic.WEATHER,
      leadTopic(sam),
      AlertTopic.TRACK,
    ])
  })

  /** Admin alerts on `phone` as `as` would turn them on. */
  const alertsOn = (phone: string, as: string) =>
    call(
      'POST',
      ADMIN_ALERTS_PATH,
      { endpoint: phone, keys: KEYS, topics: [AdminAlertTopic.WEATHER] },
      as,
    )
  const topicsOn = async (phone: string) =>
    (
      await env.DB.prepare('SELECT topic FROM push_topic WHERE endpoint = ?')
        .bind(phone)
        .all<{ topic: string }>()
    ).results.map((r) => r.topic)
  const OPERATORS_PHONE = 'https://fcm.googleapis.com/fcm/send/operators-phone'

  it("leaves everyone else's admin alerts alone", async () => {
    const sam = await samsPhone()
    await alertsOn(OPERATORS_PHONE, OPERATOR)
    await call('DELETE', personPath(sam))
    expect(await topicsOn(OPERATORS_PHONE)).toEqual([AdminAlertTopic.WEATHER])
  })

  it('knows a phone by its email in any case', async () => {
    const { sam } = await addChrisAndSam()
    await alertsOn(PHONE, 'Sam@Example.COM')
    await call('DELETE', personPath(sam))
    expect(await topicsOn(PHONE)).toEqual([])
  })

  it("stops an old operator's alerts when they come back as a race lead", async () => {
    await alertsOn(OPERATORS_PHONE, OPERATOR)
    env.ADMIN_EMAILS = 'new@example.com'
    await call(
      'POST',
      PEOPLE_PATH,
      { name: 'Marsh M.', email: OPERATOR, role: 'lead' },
      'new@example.com',
    )
    expect(await topicsOn(OPERATORS_PHONE)).toEqual([])
  })

  it("stops an old operator's alerts when someone's email becomes theirs", async () => {
    const { chris } = await addChrisAndSam()
    await alertsOn(OPERATORS_PHONE, OPERATOR)
    env.ADMIN_EMAILS = 'new@example.com'
    await call(
      'POST',
      personPath(chris),
      { ...CHRIS, email: OPERATOR },
      'new@example.com',
    )
    expect(await topicsOn(OPERATORS_PHONE)).toEqual([])
  })

  it('learns whose alerts are whose from phones that had them before', async () => {
    // Alerts turned on before phones were kept with an email.
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO push_subscription (endpoint, p256dh, auth, created_at)
         VALUES (?, ?, ?, ?)`,
      ).bind(OPERATORS_PHONE, KEYS.p256dh, KEYS.auth, NOW.toISOString()),
      env.DB.prepare(
        'INSERT INTO push_topic (topic, endpoint) VALUES (?, ?)',
      ).bind(AdminAlertTopic.WEATHER, OPERATORS_PHONE),
    ])
    // The admin page asks what its phone gets, as it does when opened.
    await call('POST', ADMIN_ALERTS_PATH, {
      endpoint: OPERATORS_PHONE,
      keys: KEYS,
    })
    env.ADMIN_EMAILS = 'new@example.com'
    await call(
      'POST',
      PEOPLE_PATH,
      { name: 'Marsh M.', email: OPERATOR, role: 'lead' },
      'new@example.com',
    )
    expect(await topicsOn(OPERATORS_PHONE)).toEqual([])
  })

  it("doesn't take over a phone's alerts by only asking about them", async () => {
    const sam = await samsPhone()
    await call('POST', ADMIN_ALERTS_PATH, { endpoint: PHONE, keys: KEYS })
    await call('DELETE', personPath(sam))
    expect(await topics()).toEqual([AlertTopic.TRACK])
  })

  it('forgets the phone when admin alerts were all it had', async () => {
    const { sam } = await addChrisAndSam()
    await call(
      'POST',
      ADMIN_ALERTS_PATH,
      { endpoint: PHONE, keys: KEYS, topics: [AdminAlertTopic.WEATHER] },
      SAM.email,
    )
    await call('DELETE', personPath(sam))
    expect(
      await env.DB.prepare(
        'SELECT COUNT(*) AS n FROM push_subscription',
      ).first(),
    ).toEqual({ n: 0 })
  })

  describe("forgets a race lead's phone when their races' drop-outs were all it had", () => {
    const phones = async () =>
      (await env.DB.prepare('SELECT endpoint FROM push_subscription').all())
        .results.length
    /** Chris's drop-outs on his phone, Sam's weather on another. */
    async function bells() {
      const ids = await addChrisAndSam()
      for (const [as, endpoint, topic] of [
        [CHRIS.email, PHONE, AdminAlertTopic.DROP_OUTS],
        [SAM.email, `${PHONE}-sam`, AdminAlertTopic.WEATHER],
      ]) {
        await call(
          'POST',
          ADMIN_ALERTS_PATH,
          { endpoint, keys: KEYS, topics: [topic] },
          as,
        )
      }
      expect(await phones()).toBe(2)
      return ids
    }

    it('when taken off', async () => {
      const { chris } = await bells()
      await call('DELETE', personPath(chris))
      expect(await phones()).toBe(1)
    })

    it('when their email changes', async () => {
      const { chris } = await bells()
      await call('POST', personPath(chris), {
        ...CHRIS,
        email: 'chris.t@example.com',
      })
      expect(await phones()).toBe(1)
    })
  })
})

describe("the operator's own row", () => {
  it("can't be changed or removed as if on the list", async () => {
    await call('POST', MY_NAME_PATH, { name: 'Marsh M.' })
    const { id } = (await env.DB.prepare(
      'SELECT id FROM person WHERE email = ?',
    )
      .bind(OPERATOR)
      .first<{ id: number }>())!
    for (const [method, body] of [
      ['POST', { ...CHRIS, email: 'friend@example.com' }],
      ['DELETE', undefined],
    ] as const) {
      const response = await call(method, personPath(id), body)
      expect(response.status).toBe(404)
      expect(await response.json()).toEqual({ error: PeopleProblem.NO_PERSON })
    }
    expect(
      await env.DB.prepare('SELECT email, name FROM person').all(),
    ).toMatchObject({ results: [{ email: OPERATOR, name: 'Marsh M.' }] })
  })
})

describe('handing the track over', () => {
  it("lets the old operator's name sign no one in, and the new operator add them", async () => {
    await call('POST', MY_NAME_PATH, { name: 'Marsh M.' })
    env.ADMIN_EMAILS = 'new@example.com'
    const old = await call('GET', AdminPath.ME, undefined, OPERATOR)
    expect(old.status).toBe(403)
    expect(await old.json()).toEqual({ error: ApiProblem.SIGN_IN })
    expect(
      (await json(call('GET', PEOPLE_PATH, undefined, 'new@example.com')))
        .people,
    ).toEqual([])
    const { people } = await json(
      call(
        'POST',
        PEOPLE_PATH,
        { name: 'Marsh M.', email: OPERATOR, role: 'admin' },
        'new@example.com',
      ),
    )
    expect(people).toEqual([
      {
        id: expect.any(Number),
        name: 'Marsh M.',
        email: OPERATOR,
        role: 'admin',
        races: 0,
      },
    ])
    expect((await call('GET', AdminPath.ME, undefined, OPERATOR)).status).toBe(
      200,
    )
  })
})

describe('signing in from the People list', () => {
  it('says who is signed in, and as what', async () => {
    await addChrisAndSam()
    expect(
      await json(call('GET', AdminPath.ME, undefined, CHRIS.email)),
    ).toEqual({
      email: CHRIS.email,
      role: StaffRole.LEAD,
      name: CHRIS.name,
    })
    expect(await json(call('GET', AdminPath.ME))).toEqual({
      email: OPERATOR,
      role: StaffRole.OWNER,
      name: null,
    })
  })

  it('keeps a race lead to their crews: nothing else answers, nothing changes', async () => {
    await addChrisAndSam()
    for (const [method, path, body] of [
      ['GET', AdminPath.VISITS],
      ['POST', AdminPath.STATUS, { status: TrackStatus.CLOSED_WET }],
      ['GET', PEOPLE_PATH],
      ['POST', PEOPLE_PATH, { ...CHRIS, email: 'friend@example.com' }],
      ['GET', '/admin/api/nothing-here'],
      ['GET', MEDIA_PATH],
      ['GET', `${MEDIA_PATH}/1/file`],
      ['POST', MEDIA_PATH, {}],
      ['POST', `${AdminPath.ME}/`, {}],
      ['POST', MY_NAME_PATH, { name: 'Chris' }],
      ['DELETE', personPath(1)],
    ] as const) {
      const response = await call(method, path, body, CHRIS.email)
      expect(response.status).toBe(403)
      expect(await response.json()).toEqual({ error: PeopleProblem.LEADS_ONLY })
    }
    expect((await json(call('GET', '/api/track'))).status).toBeNull()
    expect((await json(call('GET', PEOPLE_PATH))).people).toHaveLength(2)
  })

  it('lets an admin use the admin, but not change who signs in', async () => {
    await addChrisAndSam()
    expect(
      (await call('GET', AdminPath.VISITS, undefined, SAM.email)).status,
    ).toBe(200)
    for (const [method, path, body] of [
      ['GET', PEOPLE_PATH],
      ['POST', PEOPLE_PATH, { ...CHRIS, email: 'friend@example.com' }],
      ['POST', MY_NAME_PATH, { name: 'Sam' }],
      ['POST', personPath(1), { ...SAM, role: 'admin' }],
      ['DELETE', personPath(1)],
    ] as const) {
      const response = await call(method, path, body, SAM.email)
      expect(response.status).toBe(403)
      expect(await response.json()).toEqual({ error: PeopleProblem.OWNER_ONLY })
    }
  })

  it('stops someone removed on their very next request', async () => {
    const { chris } = await addChrisAndSam()
    expect(
      (await call('GET', AdminPath.ME, undefined, CHRIS.email)).status,
    ).toBe(200)
    await call('DELETE', personPath(chris))
    const response = await call('GET', AdminPath.ME, undefined, CHRIS.email)
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ error: ApiProblem.SIGN_IN })
  })

  it('refuses anyone neither the operator nor on the list', async () => {
    const response = await call(
      'GET',
      AdminPath.ME,
      undefined,
      'someone@example.com',
    )
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ error: ApiProblem.SIGN_IN })
  })
})
