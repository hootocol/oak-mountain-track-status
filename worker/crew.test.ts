import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { racePath, raceStatePath } from '../shared/apiPaths'
import {
  CREW_PATH,
  CrewLevel,
  CrewProblem,
  Job,
  MANY_RACES,
  MAX_NEW_A_DAY,
  MAX_NEW_FROM_ONE_PLACE,
  MY_ANSWER_PATH,
  MY_CREW_PATH,
  MY_REMINDERS_PATH,
  NEW_VOLUNTEERS_PATH,
  VOLUNTEER_COOKIE,
  VOLUNTEER_COOKIE_DAYS,
  VOLUNTEER_HEADER,
  VOLUNTEER_LIST_PATH,
  SignUpProblem,
  SignedUpIn,
  VolunteerWarning,
  approvePath,
  denyPath,
  volunteerPath,
  volunteerTopic,
  crewJobPath,
} from '../shared/crew'
import { CrewAnswer, CrewReminder } from '../shared/crewReminders'
import { crewChangeAlert, makeupOffAlert } from '../shared/crewAlerts'
import { CHANGE_KIND, PLACED_KIND, crewAlertTag } from './crewAlerts'
import { PEOPLE_PATH } from '../shared/people'
import { RaceState } from '../shared/track'
import { handle, type Env } from './api'
import { ACCESS_HEADER, type KeysFor } from './auth'
import { ApiProblem } from './routes/http'
import { AUD, TEAM, fakeAccess } from './testing/access'
import { fakeD1 } from './testing/fakeD1'
import { fakeBrowserKeys, fakeSiteKey } from './testing/push'
import { toBase64Url } from '../shared/base64url'
import { AlertTag, PushProblem, leadTopic } from '../shared/alerts'
import { ADMIN_PATH } from '../shared/adminApp'
import { dropOutAlert } from '../shared/adminAlerts'
import { HomeTrack } from '../shared/homeTrack'

const SITE = 'https://track.example.org'
// Noon at the track on Wednesday, December 30, 2026.
const NOW = new Date('2026-12-30T18:00:00Z')
const OPERATOR = 'operator@example.com'
const LEAD = 'chris@example.com'

let sign: (email: string) => Promise<string>
let keysFor: KeysFor
let env: Env
/** What Cloudflare's bot check says of the token sent; who it was asked of. */
let human: boolean
let checked: string[]
/** The time the site is called at. */
let now: Date

beforeAll(async () => {
  ;({ sign, keysFor } = await fakeAccess())
  KEYS = await fakeBrowserKeys()
  SITE_KEY = await fakeSiteKey()
})

/** A phone's alert keys, as a browser gives them. */
let KEYS: { p256dh: string; auth: string }
/** The site's alert key, for the tests that queue alerts. */
let SITE_KEY: string
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/sarahs-phone'

beforeEach(async () => {
  env = {
    DB: fakeD1(),
    ACCESS_TEAM_DOMAIN: TEAM,
    ACCESS_AUD: AUD,
    ADMIN_EMAILS: OPERATOR,
    TURNSTILE_SECRET: 'test-secret',
  }
  human = true
  checked = []
  now = NOW
  for (const date of ['2026-12-20', '2027-03-06', '2027-03-13', '2027-03-20']) {
    await env.DB.prepare(
      `INSERT INTO race (race_date, practice_start, practice_end) VALUES (?, '18:00', '19:00')`,
    )
      .bind(date)
      .run()
  }
})

const deps = () => ({
  now: () => now,
  keysFor,
  humanCheck: async (token: string) => {
    checked.push(token)
    return human
  },
})

/** A phone's own secret, as its browser makes it. */
const phone = (n: number) => `phone-${n}-`.padEnd(43, 'x')

/** A public call, from phone `n` when given. */
async function rider(
  method: string,
  path: string,
  body?: unknown,
  n?: number,
  from = n === undefined ? '' : `192.0.2.${n}`,
): Promise<Response> {
  // Each phone on its own internet connection, unless said otherwise.
  const headers: Record<string, string> = { 'CF-Connecting-IP': from }
  if (n !== undefined) headers[VOLUNTEER_HEADER] = phone(n)
  const init: RequestInit = { method, headers }
  if (body !== undefined) {
    init.body = JSON.stringify(body)
    headers['Content-Type'] = 'application/json'
  }
  return handle(new Request(SITE + path, init), env, deps())
}

/** A staff call, signed in as `as`. */
async function staff(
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
  return handle(new Request(SITE + path, init), env, deps())
}

// Test reads of the API's replies, checked by the assertions themselves.
// oxlint-disable-next-line typescript/no-explicit-any
async function json(response: Response | Promise<Response>): Promise<any> {
  return (await response).json()
}

const SARAH = {
  firstName: 'Sarah',
  lastName: 'Mitchell',
  phone: '(205) 555-0142',
  email: 'sarah@example.com',
  likes: [Job.FINISH],
  races: ['2027-03-06', '2027-03-13'],
  homeTrack: HomeTrack.OAK_MOUNTAIN,
  zip: '35124',
  check: 'turnstile-token',
}

const signUp = (body: Record<string, unknown>, n: number, from?: string) =>
  rider('POST', MY_CREW_PATH, body, n, from)

/** Turns phone `n`'s volunteer's reminders on, or off. */
const reminders = (on: boolean, n = 1, endpoint = ENDPOINT) =>
  rider('POST', MY_REMINDERS_PATH, { endpoint, keys: KEYS, on }, n)

describe('the season, for anyone (PLAN item 19)', () => {
  it('lists the races from today on, each needing a crew and a lead', async () => {
    const { races, mine } = await json(rider('GET', CREW_PATH))
    expect(races.map((r: { date: string }) => r.date)).toEqual([
      '2027-03-06',
      '2027-03-13',
      '2027-03-20',
    ])
    expect(races[0]).toEqual({
      date: '2027-03-06',
      name: null,
      registration: '18:00',
      lead: null,
      level: CrewLevel.SHORT,
      short: 3,
      open: [Job.REGISTRATION, Job.CONCESSIONS, Job.SETUP],
    })
    expect(mine).toBeNull()
  })

  it("shows each race's lead by the name volunteers know them by", async () => {
    await staff('POST', PEOPLE_PATH, {
      name: 'Chris T.',
      email: LEAD,
      role: 'lead',
    })
    await env.DB.prepare(
      `INSERT INTO race_lead (race_date, person_id, set_at)
       SELECT '2027-03-06', id, '' FROM person WHERE email = ?`,
    )
      .bind(LEAD)
      .run()
    const { races } = await json(rider('GET', CREW_PATH))
    expect(races[0].lead).toBe('Chris T.')
  })

  it("leaves out races that aren't on", async () => {
    await staff('POST', raceStatePath('2027-03-13'), {
      state: RaceState.CANCELLED,
    })
    const { races } = await json(rider('GET', CREW_PATH))
    expect(races.map((r: { date: string }) => r.date)).toEqual([
      '2027-03-06',
      '2027-03-20',
    ])
    const { mine } = await json(
      signUp({ ...SARAH, races: ['2027-03-06', '2027-03-13'] }, 1),
    )
    expect(mine.races).toEqual(['2027-03-06'])
  })
})

describe('signing up', () => {
  it('puts a volunteer on every race picked, counted at once', async () => {
    const reply = await json(signUp(SARAH, 1))
    expect(reply.mine).toEqual({
      firstName: 'Sarah',
      lastName: 'Mitchell',
      phone: '2055550142',
      email: 'sarah@example.com',
      likes: [Job.FINISH],
      races: ['2027-03-06', '2027-03-13'],
      homeTrack: HomeTrack.OAK_MOUNTAIN,
      zip: '35124',
    })
    expect(reply.races[0]).toMatchObject({
      level: CrewLevel.SHORT,
      short: 2,
    })
    expect(reply.races[2].short).toBe(3)
  })

  // To tell a volunteer from someone with no tie to the track (user,
  // 2027-01-02: "They have to select their home track"; "Add zip too").
  it('needs a new volunteer to say their home track and zip', async () => {
    for (const [left, problem] of [
      ['homeTrack', SignUpProblem.HOME_TRACK],
      ['zip', SignUpProblem.ZIP],
    ] as const) {
      const response = await signUp({ ...SARAH, [left]: undefined }, 1)
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: problem })
    }
    const { results } = await env.DB.prepare('SELECT id FROM volunteer').all()
    expect(results).toEqual([])
  })

  it('takes both the home track and zip, or neither', async () => {
    await signUp(SARAH, 1)
    for (const [left, problem] of [
      ['homeTrack', SignUpProblem.HOME_TRACK],
      ['zip', SignUpProblem.ZIP],
    ] as const) {
      const response = await signUp({ ...SARAH, [left]: undefined }, 1)
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: problem })
    }
  })

  it('keeps the home track and zip saved when a page sends none', async () => {
    await signUp(SARAH, 1)
    // As a page from before they were asked sends races.
    const { mine } = await json(
      signUp({ ...SARAH, homeTrack: undefined, zip: undefined, races: [] }, 1),
    )
    expect(mine).toMatchObject({
      homeTrack: HomeTrack.OAK_MOUNTAIN,
      zip: '35124',
      races: [],
    })
    const { mine: moved } = await json(
      signUp({ ...SARAH, homeTrack: HomeTrack.OTHER, zip: '36067' }, 1),
    )
    expect(moved).toMatchObject({ homeTrack: HomeTrack.OTHER, zip: '36067' })
  })

  it('has none for one who signed up before they were asked', async () => {
    await signUp(SARAH, 1)
    await env.DB.prepare(
      'UPDATE volunteer SET home_track = NULL, zip = NULL',
    ).run()
    const { mine } = await json(rider('GET', CREW_PATH, undefined, 1))
    expect(mine).toMatchObject({ homeTrack: null, zip: null })
    // And races are picked all the same.
    const picked = await signUp(
      { ...SARAH, homeTrack: undefined, zip: undefined, races: [] },
      1,
    )
    expect(picked.status).toBe(200)
  })

  it('knows the phone again, and shows nobody else its details', async () => {
    await signUp(SARAH, 1)
    expect(
      (await json(rider('GET', CREW_PATH, undefined, 1))).mine.races,
    ).toEqual(['2027-03-06', '2027-03-13'])
    expect((await json(rider('GET', CREW_PATH, undefined, 2))).mine).toBeNull()
    const everyone = await json(rider('GET', CREW_PATH))
    // Counted, but no one's name or number (user, 2026-12-31: "Drop the
    // checkbox"; names showed nowhere, so none are sent).
    expect(everyone.races[0].short).toBe(2)
    const sent = JSON.stringify(everyone)
    expect(sent).not.toContain('Sarah')
    expect(sent).not.toContain('Mitchell')
    expect(sent).not.toContain('0142')
    expect(everyone.races[0]).not.toHaveProperty('crew')
  })

  it('takes a sign-up from an older page that still says whether to show the name', async () => {
    // The older page's box started ticked.
    const { mine, races } = await json(signUp({ ...SARAH, showName: true }, 1))
    expect(mine).not.toHaveProperty('showName')
    expect(races[0]).toMatchObject({ short: 2 })
    // Never asked now, so a new sign-up isn't stored as agreeing to be shown.
    const shown = async () =>
      (await env.DB.prepare('SELECT show_name FROM volunteer').all()).results
    expect(await shown()).toEqual([{ show_name: 0 }])
    // And an older answer, unread, is left as it was.
    await env.DB.prepare('UPDATE volunteer SET show_name = 1').run()
    await signUp({ ...SARAH, showName: false }, 1)
    expect(await shown()).toEqual([{ show_name: 1 }])
  })

  it('changes to exactly the races picked, past races left alone', async () => {
    await env.DB.prepare(
      `INSERT INTO volunteer (token_hash, first_name, last_name, phone, show_name, created_at)
       VALUES ('x', 'Old', 'Hand', '2055550100', 1, '')`,
    ).run()
    await signUp(SARAH, 1)
    await env.DB.prepare(
      `INSERT INTO crew (race_date, volunteer_id, created_at)
       SELECT '2026-12-20', id, '' FROM volunteer WHERE first_name = 'Sarah'`,
    ).run()
    const { mine } = await json(
      signUp({ ...SARAH, races: ['2027-03-20', '2027-04-01'] }, 1),
    )
    expect(mine.races).toEqual(['2027-03-20'])
    // A race already run can't be signed up for after the fact, either.
    const late = await json(
      signUp({ ...SARAH, phone: '2055550177', races: ['2026-12-20'] }, 2),
    )
    expect(late.mine.races).toEqual([])
    const past = await env.DB.prepare(
      `SELECT COUNT(*) AS n FROM crew WHERE race_date = '2026-12-20'`,
    ).first()
    expect(past).toEqual({ n: 1 })
  })

  it('drops every race with none picked', async () => {
    await signUp(SARAH, 1)
    const { mine, races } = await json(signUp({ ...SARAH, races: [] }, 1))
    expect(mine.races).toEqual([])
    expect(races[0].short).toBe(3)
  })

  it('takes a volunteer off the list for good when they ask, but not a denied one', async () => {
    await signUp(SARAH, 1)
    const gone = await json(rider('DELETE', MY_CREW_PATH, undefined, 1))
    expect(gone.mine).toBeNull()
    expect(gone.races[0].short).toBe(3)
    const left = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM volunteer',
    ).first()
    expect(left).toEqual({ n: 0 })
    await signUp(SARAH, 2)
    const [{ id }] = (await json(staff('GET', NEW_VOLUNTEERS_PATH))).volunteers
    await staff('POST', denyPath(id), {})
    await rider('DELETE', MY_CREW_PATH, undefined, 2)
    expect((await signUp(SARAH, 2)).status).toBe(403)
    expect((await rider('DELETE', MY_CREW_PATH)).status).toBe(400)
  })

  it('says what is wrong with a sign-up it turns away', async () => {
    const response = await signUp({ ...SARAH, phone: '555-0142' }, 1)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: SignUpProblem.PHONE })
  })

  it("needs the phone's own secret", async () => {
    for (const n of [undefined]) {
      const response = await rider('POST', MY_CREW_PATH, SARAH, n)
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: CrewProblem.NO_PHONE })
    }
    const short = await handle(
      new Request(SITE + MY_CREW_PATH, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          [VOLUNTEER_HEADER]: 'abc',
        },
        body: JSON.stringify(SARAH),
      }),
      env,
      deps(),
    )
    expect(short.status).toBe(400)
  })
})

// An iPhone copies the site's cookies into the Home Screen app when it's
// added, but none of Safari's storage (the user's test, 2027-01-01): so a
// sign-up made in Safari comes along, with no form to fill in twice.
describe('carrying a sign-up into the Home Screen app', () => {
  const SET_COOKIE = 'Set-Cookie'
  const ATTRIBUTES = '; Path=/; Secure; SameSite=Lax'
  const kept = (n: number) =>
    `${VOLUNTEER_COOKIE}=${phone(n)}; Max-Age=${VOLUNTEER_COOKIE_DAYS * 86400}${ATTRIBUTES}`
  const cleared = `${VOLUNTEER_COOKIE}=; Max-Age=0${ATTRIBUTES}`
  /** A call from phone `n` that already has the cookie. */
  const withCookie = (method: string, path: string, n: number) =>
    handle(
      new Request(SITE + path, {
        method,
        headers: {
          'CF-Connecting-IP': `192.0.2.${n}`,
          [VOLUNTEER_HEADER]: phone(n),
          Cookie: `${VOLUNTEER_COOKIE}=${phone(n)}`,
        },
      }),
      env,
      deps(),
    )

  it('keeps the secret in a cookie once they sign up, and on each visit after', async () => {
    expect((await signUp(SARAH, 1)).headers.get(SET_COOKIE)).toBe(kept(1))
    const visit = await rider('GET', CREW_PATH, undefined, 1)
    expect(visit.headers.get(SET_COOKIE)).toBe(kept(1))
  })

  it("keeps this phone's own secret over an older one in the cookie", async () => {
    await signUp(SARAH, 1)
    const older = await handle(
      new Request(SITE + CREW_PATH, {
        headers: {
          [VOLUNTEER_HEADER]: phone(1),
          Cookie: `${VOLUNTEER_COOKIE}=${phone(2)}`,
        },
      }),
      env,
      deps(),
    )
    expect(older.headers.get(SET_COOKIE)).toBe(kept(1))
  })

  it('sets none for a phone not on the list, or for a visitor', async () => {
    const phoneOnly = await rider('GET', CREW_PATH, undefined, 2)
    expect(phoneOnly.headers.get(SET_COOKIE)).toBeNull()
    expect((await rider('GET', CREW_PATH)).headers.get(SET_COOKIE)).toBeNull()
  })

  it('takes it away when they leave the list', async () => {
    await signUp(SARAH, 1)
    const gone = await withCookie('DELETE', MY_CREW_PATH, 1)
    expect(gone.status).toBe(200)
    expect(gone.headers.get(SET_COOKIE)).toBe(cleared)
  })

  it('takes it away from a phone staff denied', async () => {
    await signUp(SARAH, 3)
    const [{ id }] = (await json(staff('GET', NEW_VOLUNTEERS_PATH))).volunteers
    await staff('POST', denyPath(id), {})
    const visit = await withCookie('GET', CREW_PATH, 3)
    expect(visit.headers.get(SET_COOKIE)).toBe(cleared)
    // Without the cookie, there's nothing to take away.
    const without = await rider('GET', CREW_PATH, undefined, 3)
    expect(without.headers.get(SET_COOKIE)).toBeNull()
  })
})

describe('keeping sign-ups honest (user, 2026-12-30)', () => {
  it("checks a new volunteer isn't a bot, once", async () => {
    human = false
    const bot = await signUp(SARAH, 1)
    expect(bot.status).toBe(403)
    expect(await bot.json()).toEqual({ error: CrewProblem.NOT_HUMAN })
    human = true
    expect((await signUp(SARAH, 1)).status).toBe(200)
    human = false
    expect((await signUp({ ...SARAH, check: undefined }, 1)).status).toBe(200)
    expect(checked).toEqual(['turnstile-token', 'turnstile-token'])
  })

  it('shows the bot check only when it can be checked', async () => {
    env.TURNSTILE_SITE_KEY = 'site-key'
    expect((await json(rider('GET', CREW_PATH))).check).toBe('site-key')
    // Without the secret (on this computer), a box that can't load there
    // would only hold sign-ups up.
    env.TURNSTILE_SECRET = undefined
    expect((await json(rider('GET', CREW_PATH))).check).toBeNull()
  })

  it('takes no one new in production with the bot check not set up', async () => {
    env.TURNSTILE_SECRET = undefined
    const response = await signUp(SARAH, 1)
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: CrewProblem.NOT_SET_UP })
  })

  it('takes so many new volunteers a day, while those already in can still change', async () => {
    for (let n = 0; n < MAX_NEW_A_DAY; n++) {
      expect(
        (
          await signUp(
            { ...SARAH, phone: `205555${String(n).padStart(4, '0')}` },
            n,
          )
        ).status,
      ).toBe(200)
    }
    const more = await signUp({ ...SARAH, phone: '2055559999' }, 999)
    expect(more.status).toBe(429)
    expect(await more.json()).toEqual({ error: CrewProblem.BUSY })
    expect(
      (await signUp({ ...SARAH, phone: '2055550000', races: [] }, 0)).status,
    ).toBe(200)
  })

  it("takes a few new volunteers a day from one internet connection, so junk from one place can't lock others out", async () => {
    for (let n = 0; n < MAX_NEW_FROM_ONE_PLACE; n++) {
      expect(
        (await signUp({ ...SARAH, phone: `205555000${n}` }, n, '198.51.100.7'))
          .status,
      ).toBe(200)
    }
    const more = await signUp(
      { ...SARAH, phone: '2055559999' },
      50,
      '198.51.100.7',
    )
    expect(more.status).toBe(429)
    expect(await more.json()).toEqual({ error: CrewProblem.BUSY_HERE })
    expect(
      (await signUp({ ...SARAH, phone: '2055559999' }, 50, '198.51.100.8'))
        .status,
    ).toBe(200)
  })

  it('flags new volunteers who signed up from the same connection the same day', async () => {
    await signUp(SARAH, 1, '198.51.100.7')
    await signUp({ ...SARAH, phone: '2055550177' }, 2, '198.51.100.7')
    await signUp({ ...SARAH, phone: '2055550188' }, 3, '198.51.100.9')
    const { volunteers } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
    expect(volunteers.map((v: { warnings: string[] }) => v.warnings)).toEqual([
      [VolunteerWarning.SAME_PLACE],
      [VolunteerWarning.SAME_PLACE],
      [],
    ])
  })

  it('joins the volunteer list with no races, and keeps a changed email', async () => {
    const joined = await json(signUp({ ...SARAH, races: [] }, 1))
    expect(joined.mine).toMatchObject({ races: [], email: 'sarah@example.com' })
    expect(joined.races[0].short).toBe(3)
    const changed = await json(
      signUp({ ...SARAH, email: 'Sarah.M@Example.org' }, 1),
    )
    expect(changed.mine.email).toBe('sarah.m@example.org')
    const res = await signUp({ ...SARAH, email: 'sarah' }, 1)
    expect(res.status).toBe(400)
    expect((await json(res)).error).toBe(SignUpProblem.EMAIL)
  })

  it('has no email for a volunteer who signed up before it was asked', async () => {
    await signUp(SARAH, 1)
    await env.DB.prepare('UPDATE volunteer SET email = NULL').run()
    const got = await json(rider('GET', CREW_PATH, undefined, 1))
    expect(got.mine.email).toBeNull()
    expect(got.mine.firstName).toBe('Sarah')
  })

  it('puts an approved volunteer back on the new list when their name or number changes', async () => {
    await signUp(SARAH, 1)
    const [{ id }] = (await json(staff('GET', NEW_VOLUNTEERS_PATH))).volunteers
    await staff('POST', approvePath(id), {})
    await signUp(
      { ...SARAH, likes: [], races: ['2027-03-20'], email: 'new@example.com' },
      1,
    )
    // A new email is the same person: they stay approved.
    expect((await json(staff('GET', NEW_VOLUNTEERS_PATH))).volunteers).toEqual(
      [],
    )
    for (const change of [
      { firstName: 'Mickey' },
      { lastName: 'Mouse' },
      { phone: '3125550199' },
    ]) {
      await staff('POST', approvePath(id), {})
      await signUp({ ...SARAH, ...change }, 1)
      const { volunteers } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
      expect(volunteers.map((v: { id: number }) => v.id)).toEqual([id])
      await signUp(SARAH, 1)
    }
  })
})

// Race leads manage every volunteer, as admins do (user, 2027-01-01: "They
// have the authority to make changes to volunteers on all races and manage
// all volunteers").
describe('staff changing a volunteer (user, 2027-01-01)', () => {
  const FIXED = {
    firstName: 'Sarah',
    lastName: 'Mitchell-Cole',
    phone: '(205) 555-0199',
    email: 'sarah.cole@example.com',
    likes: [Job.STAGING, Job.FINISH],
  }
  async function sarahApproved() {
    await staff('POST', PEOPLE_PATH, {
      name: 'Chris T.',
      email: LEAD,
      role: 'lead',
    })
    await signUp(SARAH, 1)
    const [{ id }] = (await json(staff('GET', NEW_VOLUNTEERS_PATH))).volunteers
    await staff('POST', approvePath(id), {})
    return id as number
  }
  const listed = async (id: number) =>
    (
      await json(staff('GET', VOLUNTEER_LIST_PATH, undefined, LEAD))
    ).volunteers.find((v: { id: number }) => v.id === id)

  it('lets a race lead fix their details, and keeps them approved', async () => {
    const id = await sarahApproved()
    const saved = await staff('POST', volunteerPath(id), FIXED, LEAD)
    expect(saved.status).toBe(200)
    expect((await json(saved)).volunteers).toHaveLength(1)
    expect(await listed(id)).toMatchObject({
      firstName: 'Sarah',
      lastName: 'Mitchell-Cole',
      name: 'Sarah Mitchell-Cole',
      phone: '2055550199',
      email: 'sarah.cole@example.com',
      likes: [Job.STAGING, Job.FINISH],
      isNew: false,
      races: ['2027-03-06', '2027-03-13'],
    })
    // What the volunteer sees of their own sign-up changes too.
    const mine = (await json(rider('GET', CREW_PATH, undefined, 1))).mine
    expect(mine).toMatchObject({
      lastName: 'Mitchell-Cole',
      phone: '2055550199',
    })
  })

  // One who signed up before email was asked has none to keep.
  it('keeps no email as none', async () => {
    const id = await sarahApproved()
    for (const email of ['', null]) {
      await staff('POST', volunteerPath(id), { ...FIXED, email }, LEAD)
      expect((await listed(id)).email).toBeNull()
    }
    const bad = await staff('POST', volunteerPath(id), { ...FIXED, email: 'x' })
    expect(bad.status).toBe(400)
  })

  it('turns away details a sign-up would, and a volunteer not on the list', async () => {
    const id = await sarahApproved()
    const bad = await staff('POST', volunteerPath(id), {
      ...FIXED,
      phone: '555',
    })
    expect(bad.status).toBe(400)
    expect(await bad.json()).toEqual({ error: SignUpProblem.PHONE })
    const gone = await staff('POST', volunteerPath(id + 99), FIXED)
    expect(gone.status).toBe(404)
    expect(await gone.json()).toEqual({ error: CrewProblem.NO_VOLUNTEER })
    expect((await listed(id)).lastName).toBe('Mitchell')
  })

  it('takes a volunteer off the list, races and all', async () => {
    const id = await sarahApproved()
    const gone = await staff('DELETE', volunteerPath(id), undefined, LEAD)
    expect(gone.status).toBe(200)
    expect((await json(gone)).volunteers).toEqual([])
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM crew').first()
    expect(left).toEqual({ n: 0 })
    // Off the list, they can sign up again.
    expect((await signUp(SARAH, 1)).status).toBe(200)
  })

  // A denied sign-up is kept so that phone and number can't sign up again:
  // changing or removing it would undo that.
  it('leaves a denied one as it is', async () => {
    const id = await sarahApproved()
    await staff('POST', denyPath(id), {})
    for (const [method, sent] of [
      ['POST', FIXED],
      ['DELETE', undefined],
    ] as const) {
      const response = await staff(method, volunteerPath(id), sent)
      expect(response.status).toBe(404)
    }
    const kept = await env.DB.prepare(
      'SELECT last_name FROM volunteer WHERE id = ?',
    )
      .bind(id)
      .first()
    expect(kept).toEqual({ last_name: 'Mitchell' })
    expect((await signUp(SARAH, 1)).status).toBe(403)
  })

  // Another staff member may deny them just after this looked.
  it('leaves one denied while it was being taken off', async () => {
    const id = await sarahApproved()
    const db = env.DB
    env.DB = new Proxy(db, {
      get(target, key) {
        if (key !== 'batch') return Reflect.get(target, key)
        return async (statements: D1PreparedStatement[]) => {
          await db
            .prepare('UPDATE volunteer SET state = ? WHERE id = ?')
            .bind('denied', id)
            .run()
          return target.batch(statements)
        }
      },
    })
    const response = await staff('DELETE', volunteerPath(id), undefined, LEAD)
    env.DB = db
    // Not said to be off the list.
    expect(response.status).toBe(404)
    const kept = await db
      .prepare('SELECT last_name FROM volunteer WHERE id = ?')
      .bind(id)
      .first()
    expect(kept).toEqual({ last_name: 'Mitchell' })
  })

  // The page open on their phone holds the races it loaded (`had`), which
  // may be from before staff changed them: its save changes only what the
  // volunteer changed there.
  it("keeps what staff changed since the volunteer's page loaded", async () => {
    const id = await sarahApproved()
    await staff('PUT', crewJobPath('2027-03-20', id), {}, LEAD)
    await staff('DELETE', crewJobPath('2027-03-06', id), {}, LEAD)
    const stale = { ...SARAH, had: ['2027-03-06', '2027-03-13'] }
    await signUp({ ...stale, races: ['2027-03-06'] }, 1)
    const { mine } = await json(rider('GET', CREW_PATH, undefined, 1))
    expect(mine.races).toEqual(['2027-03-20'])
  })

  it("takes back a race's reminders waiting for one who unpicks it", async () => {
    const id = await sarahApproved()
    for (const date of ['2027-03-06', '2027-03-13']) {
      await env.DB.prepare(
        `INSERT INTO push_alert (tag, topic, was, message, send_after)
         VALUES (?, ?, '', '{}', ?)`,
      )
        .bind(
          crewAlertTag(date, CrewReminder.AHEAD, id),
          volunteerTopic(id),
          NOW.toISOString(),
        )
        .run()
    }
    const had = ['2027-03-06', '2027-03-13']
    await signUp({ ...SARAH, races: ['2027-03-06'], had }, 1)
    const { results } = await env.DB.prepare(
      'SELECT tag FROM push_alert ORDER BY id',
    ).all<{ tag: string }>()
    expect(results.map((row) => row.tag)).toEqual([
      crewAlertTag('2027-03-06', CrewReminder.AHEAD, id),
    ])
  })

  it('keeps the reminders of a race staff put them on since the page loaded', async () => {
    env.VAPID_KEY = SITE_KEY
    const id = await sarahApproved()
    await staff('PUT', crewJobPath('2027-03-20', id), {}, LEAD)
    await env.DB.prepare(
      `INSERT INTO push_alert (tag, topic, was, message, send_after)
       VALUES (?, ?, '', '{}', ?)`,
    )
      .bind(
        crewAlertTag('2027-03-20', CrewReminder.AHEAD, id),
        volunteerTopic(id),
        NOW.toISOString(),
      )
      .run()
    const had = ['2027-03-06', '2027-03-13']
    await signUp({ ...SARAH, had }, 1)
    const { results } = await env.DB.prepare(
      'SELECT tag FROM push_alert ORDER BY id',
    ).all<{ tag: string }>()
    expect(results.map((row) => row.tag)).toEqual([
      crewAlertTag('2027-03-20', PLACED_KIND, id),
      crewAlertTag('2027-03-20', CrewReminder.AHEAD, id),
    ])
  })

  it("takes back staff's word on a race they then change themselves", async () => {
    env.VAPID_KEY = SITE_KEY
    const id = await sarahApproved()
    await staff('PUT', crewJobPath('2027-03-20', id), {}, LEAD)
    await staff('DELETE', crewJobPath('2027-03-06', id), {}, LEAD)
    const had = ['2027-03-13', '2027-03-20']
    // Off Mar 20 and back on Mar 6, as they'd have it.
    await signUp({ ...SARAH, races: ['2027-03-06', '2027-03-13'], had }, 1)
    const { results } = await env.DB.prepare(
      `SELECT tag FROM push_alert WHERE sent_to IS NULL AND is_done = 0`,
    ).all<{ tag: string }>()
    expect(results).toEqual([])
  })

  it('takes it back too when they make the change staff already made', async () => {
    env.VAPID_KEY = SITE_KEY
    const id = await sarahApproved()
    await staff('DELETE', crewJobPath('2027-03-06', id), {}, LEAD)
    await staff('PUT', crewJobPath('2027-03-20', id), {}, LEAD)
    const had = ['2027-03-06', '2027-03-13']
    // Unticks Mar 6 and ticks Mar 20, as staff had just done.
    await signUp({ ...SARAH, races: ['2027-03-13', '2027-03-20'], had }, 1)
    const { results } = await env.DB.prepare(
      `SELECT tag FROM push_alert WHERE sent_to IS NULL AND is_done = 0`,
    ).all<{ tag: string }>()
    expect(results).toEqual([])
  })

  it("takes back staff's word on a race an older page unticks", async () => {
    env.VAPID_KEY = SITE_KEY
    const id = await sarahApproved()
    await staff('PUT', crewJobPath('2027-03-20', id), {}, LEAD)
    // An older page says nothing of what it had: the list is theirs.
    await signUp({ ...SARAH, races: ['2027-03-06'] }, 1)
    const { results } = await env.DB.prepare(
      `SELECT tag FROM push_alert WHERE sent_to IS NULL AND is_done = 0`,
    ).all<{ tag: string }>()
    expect(results).toEqual([])
  })

  it('takes every race ticked from one signing up anew, whatever the page had', async () => {
    const had = ['2027-03-06', '2027-03-13']
    await signUp({ ...SARAH, had }, 1)
    const { mine } = await json(rider('GET', CREW_PATH, undefined, 1))
    expect(mine.races).toEqual(['2027-03-06', '2027-03-13'])
  })

  it('still takes every race from a page that sends none it had', async () => {
    const id = await sarahApproved()
    await staff('PUT', crewJobPath('2027-03-20', id), {}, LEAD)
    await signUp({ ...SARAH, races: ['2027-03-06'] }, 1)
    const { mine } = await json(rider('GET', CREW_PATH, undefined, 1))
    expect(mine.races).toEqual(['2027-03-06'])
  })

  it('turns away races it had that are not dates', async () => {
    await sarahApproved()
    const bad = await signUp({ ...SARAH, had: ['soon'] }, 1)
    expect(bad.status).toBe(400)
    expect(await bad.json()).toEqual({ error: SignUpProblem.RACES })
  })

  it('is for staff only', async () => {
    const id = await sarahApproved()
    expect((await rider('POST', volunteerPath(id), FIXED)).status).toBe(403)
    expect((await rider('DELETE', volunteerPath(id))).status).toBe(403)
  })
})

describe('approving and denying new volunteers, after the fact', () => {
  /** Sarah, then a second sign-up with her number, then a stranger. */
  async function threeNew() {
    await signUp(SARAH, 1)
    await signUp({ ...SARAH, firstName: 'Sara', lastName: 'Mitchel' }, 2)
    await signUp(
      {
        ...SARAH,
        firstName: 'Kim',
        lastName: 'Lee',
        phone: '2055550177',
        races: ['2027-03-20'],
      },
      3,
    )
    const { volunteers } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
    const id = (first: string) =>
      volunteers.find((v: { name: string }) => v.name.startsWith(first)).id
    return { sarah: id('Sarah'), sara: id('Sara '), kim: id('Kim') }
  }

  it('lists them for staff with their full name, number, races and what looks wrong', async () => {
    await threeNew()
    const { volunteers } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
    expect(volunteers).toEqual([
      {
        id: expect.any(Number),
        name: 'Sarah Mitchell',
        phone: '2055550142',
        signedUp: NOW.toISOString(),
        // A page from before it was asked says neither.
        signedUpIn: null,
        races: ['2027-03-06', '2027-03-13'],
        // Where they ride and live, where staff decide (review, 2027-01-02).
        homeTrack: HomeTrack.OAK_MOUNTAIN,
        zip: '35124',
        miles: 2,
        warnings: [VolunteerWarning.SAME_PHONE],
        takesOver: [],
      },
      expect.objectContaining({
        name: 'Sara Mitchel',
        warnings: [VolunteerWarning.SAME_PHONE],
      }),
      expect.objectContaining({
        name: 'Kim Lee',
        warnings: [],
        races: ['2027-03-20'],
      }),
    ])
  })

  it('flags a new volunteer on more than a few races at once', async () => {
    const days = Array.from(
      { length: MANY_RACES + 1 },
      (_, i) => `2027-04-${String(i + 1).padStart(2, '0')}`,
    )
    for (const date of days) {
      await env.DB.prepare(
        `INSERT INTO race (race_date, practice_start, practice_end) VALUES (?, '18:00', '19:00')`,
      )
        .bind(date)
        .run()
    }
    await signUp({ ...SARAH, races: days }, 1)
    await signUp({ ...SARAH, phone: '2055550177', races: days.slice(1) }, 2)
    const { volunteers } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
    expect(volunteers.map((v: { warnings: string[] }) => v.warnings)).toEqual([
      [VolunteerWarning.MANY_RACES],
      [],
    ])
  })

  it('lets a race lead approve and deny too, and nobody signed out', async () => {
    await staff('POST', PEOPLE_PATH, {
      name: 'Chris T.',
      email: LEAD,
      role: 'lead',
    })
    const { kim } = await threeNew()
    expect((await staff('POST', approvePath(kim), {}, LEAD)).status).toBe(200)
    const out = await rider('GET', NEW_VOLUNTEERS_PATH)
    expect(out.status).toBe(403)
    expect(await out.json()).toEqual({ error: ApiProblem.SIGN_IN })
  })

  it('takes an approved volunteer off the list for good', async () => {
    const { kim } = await threeNew()
    const { volunteers } = await json(staff('POST', approvePath(kim), {}))
    expect(volunteers.map((v: { name: string }) => v.name)).toEqual([
      'Sarah Mitchell',
      'Sara Mitchel',
    ])
    expect((await json(rider('GET', CREW_PATH))).races[2].short).toBe(2)
  })

  it('takes a denied one off every race, and lets neither the phone nor the number back', async () => {
    const { sara } = await threeNew()
    const { volunteers } = await json(staff('POST', denyPath(sara), {}))
    expect(volunteers.map((v: { name: string }) => v.name)).toEqual([
      'Sarah Mitchell',
      'Kim Lee',
    ])
    expect((await json(rider('GET', CREW_PATH))).races[0].short).toBe(2)
    expect((await json(rider('GET', CREW_PATH, undefined, 2))).mine).toBeNull()
    const kept = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM crew WHERE volunteer_id = ?',
    )
      .bind(sara)
      .first()
    expect(kept).toEqual({ n: 0 })
    // The name and number stay, to keep them out; the email, home track
    // and zip block nothing, so they go.
    expect(
      await env.DB.prepare(
        'SELECT first_name, phone, email, likes, home_track, zip FROM volunteer WHERE id = ?',
      )
        .bind(sara)
        .first(),
    ).toEqual({
      first_name: 'Sara',
      phone: '2055550142',
      email: null,
      likes: '[]',
      home_track: null,
      zip: null,
    })
    for (const [n, number] of [
      [2, '2055550111'],
      [9, SARAH.phone],
    ] as const) {
      const again = await signUp({ ...SARAH, phone: number }, n)
      expect(again.status).toBe(403)
      expect(await again.json()).toEqual({ error: CrewProblem.CLOSED })
    }
  })

  it("doesn't lock out an approved volunteer when their duplicate is denied", async () => {
    const { sarah, sara } = await threeNew()
    await staff('POST', approvePath(sarah), {})
    await staff('POST', denyPath(sara), {})
    // Sarah, on a new phone: back on the list for staff, flagged.
    const again = await signUp(SARAH, 9)
    expect(again.status).toBe(200)
    const { volunteers } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
    expect(volunteers).toEqual([
      expect.objectContaining({ name: 'Kim Lee' }),
      expect.objectContaining({
        name: 'Sarah Mitchell',
        warnings: [VolunteerWarning.SAME_PHONE],
      }),
    ])
  })

  describe('a sign-up in Safari, then in the Home Screen app (user, 2027-01-01)', () => {
    /** What "Approve and move" sends: the sign-ups staff were shown. */
    const moving = (...ids: number[]) => ({ takeOver: ids })

    it('approves without moving anything unless asked to: "Approve only" keeps both (user, 2027-01-01)', async () => {
      const { safari, app } = await safariThenApp()
      const approved = await json(staff('POST', approvePath(app), moving()))
      expect(approved.moved).toEqual([])
      expect(
        (await json(rider('GET', CREW_PATH, undefined, 1))).mine.races,
      ).toEqual(SARAH.races)
      expect(
        (await json(rider('GET', CREW_PATH, undefined, 2))).mine.races,
      ).toEqual(['2027-03-20'])
      expect(
        await env.DB.prepare('SELECT state FROM volunteer WHERE id = ?')
          .bind(safari)
          .first(),
      ).toEqual({ state: 'approved' })
    })

    /** A new volunteer as the staff route gives it, for the tests' reads. */
    interface NewVolunteerSeen {
      id: number
      signedUpIn: string | null
      warnings: string[]
      takesOver: { id: number; name: string }[]
    }

    /** Sarah in Safari (approved, with a job), then in the app on a new race. */
    async function safariThenApp() {
      await signUp({ ...SARAH, inApp: false }, 1)
      const { volunteers: first } = await json(
        staff('GET', NEW_VOLUNTEERS_PATH),
      )
      const safari = first[0].id as number
      await staff('POST', approvePath(safari), {})
      await env.DB.prepare(
        `UPDATE crew SET job = ?, answer = ? WHERE volunteer_id = ? AND race_date = '2027-03-06'`,
      )
        .bind(Job.GATE, CrewAnswer.YES, safari)
        .run()
      await reminders(true, 1)
      // A reminder on its way to it.
      await env.DB.prepare(
        `INSERT INTO push_alert (tag, topic, was, message, send_after)
         VALUES ('reminder', ?, '', '{}', '')`,
      )
        .bind(volunteerTopic(safari))
        .run()
      await signUp({ ...SARAH, races: ['2027-03-20'], inApp: true }, 2)
      const { volunteers } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
      return { safari, app: volunteers[0].id as number }
    }

    /** Whether a reminder is still on its way to the volunteer. */
    const reminderFor = async (volunteer: number) =>
      (await env.DB.prepare('SELECT 1 FROM push_alert WHERE topic = ?')
        .bind(volunteerTopic(volunteer))
        .first()) !== null

    it('tells staff where each sign-up was made, once, and that approving moves the races', async () => {
      const { safari } = await safariThenApp()
      // Saving again from the app doesn't change where Safari's was made.
      await signUp({ ...SARAH, inApp: true }, 1)
      const { volunteers: listed } = await json(
        staff('GET', VOLUNTEER_LIST_PATH),
      )
      expect(
        listed.map((v: { signedUpIn: string }) => v.signedUpIn).sort(),
      ).toEqual([SignedUpIn.APP, SignedUpIn.BROWSER])
      const { volunteers } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
      // Who approving it removes, by name, with their races to come.
      expect(volunteers).toEqual([
        expect.objectContaining({
          signedUpIn: SignedUpIn.APP,
          warnings: [VolunteerWarning.TAKES_OVER],
          takesOver: [{ id: safari, name: 'Sarah Mitchell' }],
        }),
      ])
    })

    it('tells staff to approve the app one, on the one it would take over', async () => {
      await signUp({ ...SARAH, inApp: false }, 1)
      await signUp({ ...SARAH, races: ['2027-03-20'], inApp: true }, 2)
      const { volunteers } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
      expect(
        volunteers.map((v: NewVolunteerSeen) => [v.signedUpIn, v.warnings]),
      ).toEqual([
        [SignedUpIn.BROWSER, [VolunteerWarning.IN_APP_TOO]],
        [SignedUpIn.APP, [VolunteerWarning.TAKES_OVER]],
      ])
      expect(volunteers[0].takesOver).toEqual([])
    })

    it("doesn't take over another sign-up made in the app", async () => {
      await signUp({ ...SARAH, inApp: true }, 1)
      await signUp({ ...SARAH, races: ['2027-03-20'], inApp: true }, 2)
      const { volunteers } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
      expect(
        volunteers.map((v: NewVolunteerSeen) => [v.warnings, v.takesOver]),
      ).toEqual([
        [[VolunteerWarning.SAME_PHONE], []],
        [[VolunteerWarning.SAME_PHONE], []],
      ])
      await staff('POST', approvePath(volunteers[1].id), {})
      expect(
        (await json(rider('GET', CREW_PATH, undefined, 1))).mine.races,
      ).toEqual(SARAH.races)
    })

    it("keeps the Safari sign-up's home track and zip when the app one has none", async () => {
      const { safari, app } = await safariThenApp()
      await env.DB.prepare(
        'UPDATE volunteer SET home_track = NULL, zip = NULL WHERE id = ?',
      )
        .bind(app)
        .run()
      await env.DB.prepare(
        "UPDATE volunteer SET home_track = 'other', zip = '36067' WHERE id = ?",
      )
        .bind(safari)
        .run()
      await staff('POST', approvePath(app), moving(safari))
      const { mine } = await json(rider('GET', CREW_PATH, undefined, 2))
      expect(mine).toMatchObject({ homeTrack: HomeTrack.OTHER, zip: '36067' })
    })

    it("keeps the app sign-up's own home track and zip", async () => {
      const { safari, app } = await safariThenApp()
      await env.DB.prepare(
        "UPDATE volunteer SET home_track = 'other', zip = '36067' WHERE id = ?",
      )
        .bind(safari)
        .run()
      await staff('POST', approvePath(app), moving(safari))
      const { mine } = await json(rider('GET', CREW_PATH, undefined, 2))
      expect(mine).toMatchObject({
        homeTrack: HomeTrack.OAK_MOUNTAIN,
        zip: '35124',
      })
    })

    it('moves the Safari sign-up onto the app one when staff approve it', async () => {
      const { safari, app } = await safariThenApp()
      const approved = await json(
        staff('POST', approvePath(app), moving(safari)),
      )
      // Who it moved, as staff are told.
      expect(approved.moved).toEqual(['Sarah Mitchell'])
      // The app has every race, the Safari one's job and answer kept.
      const { mine } = await json(rider('GET', CREW_PATH, undefined, 2))
      expect(mine.races).toEqual(['2027-03-06', '2027-03-13', '2027-03-20'])
      expect(
        await env.DB.prepare(
          `SELECT job, answer FROM crew WHERE volunteer_id = ? AND race_date = '2027-03-06'`,
        )
          .bind(app)
          .first(),
      ).toEqual({ job: Job.GATE, answer: CrewAnswer.YES })
      // The Safari one is gone, with its reminders, and counted once.
      expect(
        (await json(rider('GET', CREW_PATH, undefined, 1))).mine,
      ).toBeNull()
      expect(
        await env.DB.prepare('SELECT 1 FROM volunteer WHERE id = ?')
          .bind(safari)
          .first(),
      ).toBeNull()
      expect(
        await env.DB.prepare('SELECT 1 FROM push_topic WHERE topic = ?')
          .bind(volunteerTopic(safari))
          .first(),
      ).toBeNull()
      expect(await reminderFor(safari)).toBe(false)
      const { volunteers } = await json(staff('GET', VOLUNTEER_LIST_PATH))
      expect(volunteers.map((v: { id: number }) => v.id)).toEqual([app])
      expect(
        await env.DB.prepare('SELECT COUNT(*) AS n FROM crew').first(),
      ).toEqual({ n: 3 })
    })

    // Picking a race again in the app is their newer word (user, 2027-01-01:
    // "Coming"), so the app one's answer stands on a race both are on.
    it("merges a race both are on: the app one's job first, and its answer", async () => {
      const { safari, app } = await safariThenApp()
      // They picked March 6 and 13 again in the app. On the 6th they answer
      // No; on the 13th a lead gives them staging, the Safari one gate, and
      // the Safari one had said No.
      await signUp(
        {
          ...SARAH,
          races: ['2027-03-06', '2027-03-13', '2027-03-20'],
          inApp: true,
        },
        2,
      )
      await env.DB.prepare(
        `UPDATE crew SET answer = ? WHERE volunteer_id = ? AND race_date = '2027-03-06'`,
      )
        .bind(CrewAnswer.NO, app)
        .run()
      await env.DB.prepare(
        `UPDATE crew SET job = ? WHERE volunteer_id = ? AND race_date = '2027-03-13'`,
      )
        .bind(Job.STAGING, app)
        .run()
      await env.DB.prepare(
        `UPDATE crew SET job = ? WHERE volunteer_id = ? AND race_date = '2027-03-13'`,
      )
        .bind(Job.GATE, safari)
        .run()
      await env.DB.prepare(
        `UPDATE crew SET answer = ? WHERE volunteer_id = ? AND race_date = '2027-03-13'`,
      )
        .bind(CrewAnswer.NO, safari)
        .run()
      await staff('POST', approvePath(app), moving(safari))
      const { results } = await env.DB.prepare(
        `SELECT race_date, job, answer FROM crew WHERE volunteer_id = ?
         AND race_date < '2027-03-20' ORDER BY race_date`,
      )
        .bind(app)
        .all()
      expect(results).toEqual([
        // The Safari one's job, where the app one had none; its own answer.
        { race_date: '2027-03-06', job: Job.GATE, answer: CrewAnswer.NO },
        // Its own job over the Safari one's, and coming: picked again.
        { race_date: '2027-03-13', job: Job.STAGING, answer: null },
      ])
    })

    it.each([
      ['denied', 'denied'],
      ['approved only', 'approved'],
    ])(
      'moves nothing if another staff member %s the app one just before',
      async (_, state) => {
        const { safari, app } = await safariThenApp()
        // The app one made before home track was asked: nothing of the
        // Safari one's comes to it either.
        await env.DB.prepare(
          'UPDATE volunteer SET home_track = NULL, zip = NULL WHERE id = ?',
        )
          .bind(app)
          .run()
        // They act between this approval's look and its move.
        const batch = env.DB.batch.bind(env.DB)
        let first = true
        env.DB.batch = (async (statements: D1PreparedStatement[]) => {
          if (first) {
            first = false
            await env.DB.prepare('UPDATE volunteer SET state = ? WHERE id = ?')
              .bind(state, app)
              .run()
          }
          return batch(statements)
        }) as typeof env.DB.batch
        const approved = await json(
          staff('POST', approvePath(app), moving(safari)),
        )
        expect(approved.moved).toEqual([])
        expect(
          (await json(rider('GET', CREW_PATH, undefined, 1))).mine.races,
        ).toEqual(SARAH.races)
        expect(await reminderFor(safari)).toBe(true)
        expect(
          await env.DB.prepare('SELECT 1 FROM push_topic WHERE topic = ?')
            .bind(volunteerTopic(safari))
            .first(),
        ).not.toBeNull()
        expect(
          await env.DB.prepare(
            'SELECT COUNT(*) AS n FROM crew WHERE volunteer_id = ?',
          )
            .bind(app)
            .first(),
        ).toEqual({ n: 1 })
        expect(
          await env.DB.prepare(
            'SELECT home_track, zip FROM volunteer WHERE id = ?',
          )
            .bind(app)
            .first(),
        ).toEqual({ home_track: null, zip: null })
      },
    )

    it("carries a Yes to a race the app one picked but hasn't answered", async () => {
      // The Safari one said Yes for March 6; the app one picked it again.
      const { safari, app } = await safariThenApp()
      await signUp(
        { ...SARAH, races: ['2027-03-06', '2027-03-20'], inApp: true },
        2,
      )
      await staff('POST', approvePath(app), moving(safari))
      expect(
        await env.DB.prepare(
          `SELECT answer FROM crew WHERE volunteer_id = ? AND race_date = '2027-03-06'`,
        )
          .bind(app)
          .first(),
      ).toEqual({ answer: CrewAnswer.YES })
    })

    it('carries a No on a race only the Safari one had', async () => {
      const { safari, app } = await safariThenApp()
      await env.DB.prepare(
        `UPDATE crew SET answer = ? WHERE volunteer_id = ? AND race_date = '2027-03-13'`,
      )
        .bind(CrewAnswer.NO, safari)
        .run()
      await staff('POST', approvePath(app), moving(safari))
      expect(
        await env.DB.prepare(
          `SELECT answer FROM crew WHERE volunteer_id = ? AND race_date = '2027-03-13'`,
        )
          .bind(app)
          .first(),
      ).toEqual({ answer: CrewAnswer.NO })
    })

    it('names a sign-up it moved that had no races left', async () => {
      const { safari, app } = await safariThenApp()
      await env.DB.prepare('DELETE FROM crew WHERE volunteer_id = ?')
        .bind(safari)
        .run()
      const approved = await json(
        staff('POST', approvePath(app), moving(safari)),
      )
      expect(approved.moved).toEqual(['Sarah Mitchell'])
    })

    it('names only the sign-ups this approval moved', async () => {
      const { safari, app } = await safariThenApp()
      // A second app sign-up with the number, approved with the move just
      // before this one: it took Sarah's races.
      await signUp({ ...SARAH, races: ['2027-03-27'], inApp: true }, 3)
      const { volunteers } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
      const second = volunteers.find((v: { id: number }) => v.id !== app).id
      const batch = env.DB.batch.bind(env.DB)
      let first = true
      env.DB.batch = (async (statements: D1PreparedStatement[]) => {
        if (first) {
          first = false
          env.DB.batch = batch
          await staff('POST', approvePath(second), moving(safari))
        }
        return batch(statements)
      }) as typeof env.DB.batch
      const approved = await json(
        staff('POST', approvePath(app), moving(safari)),
      )
      expect(approved.moved).toEqual([])
    })

    it('moves only the sign-ups staff were shown', async () => {
      const { safari, app } = await safariThenApp()
      // Another sign-up with the number arrives after staff looked.
      await signUp(
        { ...SARAH, firstName: 'Pat', races: ['2027-03-13'], inApp: false },
        3,
      )
      const approved = await json(
        staff('POST', approvePath(app), moving(safari)),
      )
      expect(approved.moved).toEqual(['Sarah Mitchell'])
      expect(
        (await json(rider('GET', CREW_PATH, undefined, 3))).mine.races,
      ).toEqual(['2027-03-13'])
    })

    it('moves nothing, and approves nothing, if the move fails: it can be tried again', async () => {
      const { safari, app } = await safariThenApp()
      const db = env.DB as D1Database & { exec: (sql: string) => void }
      db.exec(`CREATE TRIGGER stuck BEFORE DELETE ON volunteer
        BEGIN SELECT RAISE(ABORT, 'stuck'); END`)
      await expect(
        staff('POST', approvePath(app), moving(safari)),
      ).rejects.toThrow('stuck')
      db.exec('DROP TRIGGER stuck')
      const { volunteers } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
      expect(volunteers.map((v: { id: number }) => v.id)).toEqual([app])
      expect(
        (await json(rider('GET', CREW_PATH, undefined, 1))).mine.races,
      ).toEqual(SARAH.races)
      // Tried again, it goes through.
      await staff('POST', approvePath(app), moving(safari))
      expect(
        (await json(rider('GET', CREW_PATH, undefined, 1))).mine,
      ).toBeNull()
    })

    it('moves nothing for another number, a denied one, or approving the Safari one', async () => {
      await signUp({ ...SARAH, inApp: false }, 1)
      await signUp(
        { ...SARAH, firstName: 'Kim', phone: '2055550177', inApp: false },
        3,
      )
      await signUp({ ...SARAH, races: ['2027-03-20'], inApp: true }, 2)
      const id = async (n: number) =>
        (await json(rider('GET', CREW_PATH, undefined, n))).mine
      const { volunteers } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
      const [safari, , app] = volunteers.map((v: { id: number }) => v.id)
      // Approving the Safari one leaves the app one alone.
      await staff('POST', approvePath(safari), {})
      expect((await id(2)).races).toEqual(['2027-03-20'])
      // A denied one keeps its record, to keep it out.
      await staff('POST', denyPath(safari), {})
      // Nothing left to take over: just the same number.
      const { volunteers: left } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
      expect(left.map((v: { warnings: string[] }) => v.warnings)).toEqual([
        [],
        [VolunteerWarning.SAME_PHONE],
      ])
      // Even asked to, it doesn't take over a denied one.
      await staff('POST', approvePath(app), moving(safari))
      expect(
        await env.DB.prepare('SELECT state FROM volunteer WHERE id = ?')
          .bind(safari)
          .first(),
      ).toEqual({ state: 'denied' })
      expect((await id(2)).races).toEqual(['2027-03-20'])
      // Kim, on another number, is untouched.
      expect((await id(3)).races).toEqual(SARAH.races)
    })

    it('moves nothing for a sign-up from a page that said neither', async () => {
      await signUp(SARAH, 1)
      await signUp({ ...SARAH, races: ['2027-03-20'] }, 2)
      const { volunteers } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
      expect(volunteers.map((v: { warnings: string[] }) => v.warnings)).toEqual(
        [[VolunteerWarning.SAME_PHONE], [VolunteerWarning.SAME_PHONE]],
      )
      await staff('POST', approvePath(volunteers[1].id), {})
      expect(
        (await json(rider('GET', CREW_PATH, undefined, 1))).mine.races,
      ).toEqual(SARAH.races)
    })
  })

  it('says so for a volunteer it has no record of', async () => {
    const response = await staff('POST', approvePath(99), {})
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: CrewProblem.NO_VOLUNTEER })
  })
})

describe('the volunteer list (user, 2026-12-31)', () => {
  it('lists everyone on it but the denied, by name, with their races from today on', async () => {
    // Sarah, approved, on two races; Kim, new, on none; Sara, denied.
    await signUp(SARAH, 1)
    await signUp(
      {
        ...SARAH,
        firstName: 'Kim',
        lastName: 'Lee',
        phone: '2055550177',
        email: 'kim@example.com',
        likes: [Job.REGISTRATION, Job.GRILL],
        races: [],
        homeTrack: HomeTrack.OTHER,
        zip: '90210',
      },
      2,
    )
    await signUp({ ...SARAH, firstName: 'Sara', phone: '2055550111' }, 3)
    const { volunteers: fresh } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
    const id = (name: string) =>
      fresh.find((v: { name: string }) => v.name === name).id
    await staff('POST', approvePath(id('Sarah Mitchell')), {})
    await staff('POST', denyPath(id('Sara Mitchell')), {})
    // Sarah's first race is over: the list shows what's to come.
    now = new Date('2027-03-10T18:00:00Z')
    const { volunteers } = await json(staff('GET', VOLUNTEER_LIST_PATH))
    expect(volunteers).toEqual([
      {
        id: id('Kim Lee'),
        name: 'Kim Lee',
        firstName: 'Kim',
        lastName: 'Lee',
        phone: '2055550177',
        email: 'kim@example.com',
        signedUp: NOW.toISOString(),
        signedUpIn: null,
        likes: [Job.REGISTRATION, Job.GRILL],
        races: [],
        isNew: true,
        homeTrack: HomeTrack.OTHER,
        zip: '90210',
        miles: 1814,
        helped: 0,
      },
      {
        id: id('Sarah Mitchell'),
        name: 'Sarah Mitchell',
        firstName: 'Sarah',
        lastName: 'Mitchell',
        phone: '2055550142',
        email: 'sarah@example.com',
        signedUp: NOW.toISOString(),
        signedUpIn: null,
        likes: [Job.FINISH],
        races: ['2027-03-13'],
        isNew: false,
        homeTrack: HomeTrack.OAK_MOUNTAIN,
        zip: '35124',
        miles: 2,
        // March 6's race, over.
        helped: 1,
      },
    ])
  })

  // How much they've helped, to sort by (user, 2027-01-02): a past race
  // they were on and didn't say they couldn't make, of those held.
  it("counts today's race as coming up, not helped at yet", async () => {
    await signUp(SARAH, 1)
    // 8 am at the track on race day, March 6.
    now = new Date('2027-03-06T14:00:00Z')
    const { volunteers } = await json(staff('GET', VOLUNTEER_LIST_PATH))
    expect(volunteers[0]).toMatchObject({
      helped: 0,
      races: ['2027-03-06', '2027-03-13'],
    })
  })

  it("counts the races they've helped at, not those they couldn't make or that were called off", async () => {
    await signUp(SARAH, 1)
    await signUp(
      { ...SARAH, firstName: 'Kim', phone: '2055550177', zip: '99999' },
      2,
    )
    now = new Date('2027-03-03T16:00:00Z')
    await rider(
      'POST',
      MY_ANSWER_PATH,
      { date: '2027-03-06', answer: CrewAnswer.NO },
      2,
    )
    await env.DB.prepare(
      "UPDATE race SET state = 'cancelled' WHERE race_date = '2027-03-13'",
    ).run()
    now = new Date('2027-03-20T18:00:00Z')
    const { volunteers } = await json(staff('GET', VOLUNTEER_LIST_PATH))
    expect(
      volunteers.map((v: { name: string; helped: number; miles: unknown }) => [
        v.name,
        v.helped,
        v.miles,
      ]),
    ).toEqual([
      // A zip that isn't on the list has no miles.
      ['Kim Mitchell', 0, null],
      ['Sarah Mitchell', 1, 2],
    ])
  })

  it("leaves out a race they said they can't make, so they show as needing one", async () => {
    const onlyMarch6 = { ...SARAH, races: ['2027-03-06'] }
    await signUp(SARAH, 1)
    await signUp({ ...onlyMarch6, firstName: 'Kim', phone: '2055550177' }, 2)
    await signUp({ ...onlyMarch6, firstName: 'Lee', phone: '2055550188' }, 3)
    // 10 am at the track, three days before the race on March 6.
    now = new Date('2027-03-03T16:00:00Z')
    const answers = [CrewAnswer.NO, CrewAnswer.NO, CrewAnswer.YES]
    for (const [i, answer] of answers.entries()) {
      await rider('POST', MY_ANSWER_PATH, { date: '2027-03-06', answer }, i + 1)
    }
    const races = async (path: string) =>
      (await json(staff('GET', path))).volunteers.map(
        (v: { name: string; races: string[] }) => [v.name, v.races],
      )
    expect(await races(VOLUNTEER_LIST_PATH)).toEqual([
      ['Kim Mitchell', []],
      ['Lee Mitchell', ['2027-03-06']],
      ['Sarah Mitchell', ['2027-03-13']],
    ])
    // New volunteers still shows every race they're on.
    expect(new Map(await races(NEW_VOLUNTEERS_PATH))).toEqual(
      new Map([
        ['Kim Mitchell', ['2027-03-06']],
        ['Lee Mitchell', ['2027-03-06']],
        ['Sarah Mitchell', ['2027-03-06', '2027-03-13']],
      ]),
    )
  })

  it('shows a race lead the whole list, and nobody signed out', async () => {
    await staff('POST', PEOPLE_PATH, {
      name: 'Chris T.',
      email: LEAD,
      role: 'lead',
    })
    await signUp(SARAH, 1)
    const { volunteers } = await json(
      staff('GET', VOLUNTEER_LIST_PATH, undefined, LEAD),
    )
    expect(volunteers.map((v: { name: string }) => v.name)).toEqual([
      'Sarah Mitchell',
    ])
    const out = await rider('GET', VOLUNTEER_LIST_PATH)
    expect(out.status).toBe(403)
    expect(await out.json()).toEqual({ error: ApiProblem.SIGN_IN })
  })
})

describe('reminders by site alerts (user, 2026-12-31)', () => {
  const topics = async () =>
    (
      await env.DB.prepare(
        'SELECT topic, endpoint FROM push_topic ORDER BY topic',
      ).all()
    ).results
  const browsers = async () =>
    (
      (await env.DB.prepare(
        'SELECT COUNT(*) AS n FROM push_subscription',
      ).first()) as { n: number }
    ).n
  const idOf = async (n: number) => {
    await signUp(SARAH, n)
    const row = await env.DB.prepare(
      'SELECT MAX(id) AS id FROM volunteer',
    ).first<{
      id: number
    }>()
    return row!.id
  }

  it("turns a volunteer's reminders on for their phone alone", async () => {
    const id = await idOf(1)
    await signUp({ ...SARAH, firstName: 'Kim', phone: '(205) 555-0199' }, 2)
    const got = await json(reminders(true))
    expect(got.reminders).toBe(true)
    expect(got.mine.firstName).toBe('Sarah')
    expect(await topics()).toEqual([
      { topic: `volunteer-${id}`, endpoint: ENDPOINT },
    ])
    expect((await json(rider('GET', CREW_PATH, undefined, 1))).reminders).toBe(
      true,
    )
    expect((await json(rider('GET', CREW_PATH, undefined, 2))).reminders).toBe(
      false,
    )
    expect((await json(rider('GET', CREW_PATH))).reminders).toBe(false)
  })

  it("turns them off, leaving the phone's other alerts", async () => {
    await idOf(1)
    await reminders(true)
    await env.DB.prepare(
      `INSERT INTO push_topic (topic, endpoint) VALUES ('track', ?)`,
    )
      .bind(ENDPOINT)
      .run()
    const got = await json(reminders(false))
    expect(got.reminders).toBe(false)
    expect(await topics()).toEqual([{ topic: 'track', endpoint: ENDPOINT }])
    await env.DB.prepare('DELETE FROM push_topic').run()
    await reminders(true)
    await reminders(false)
    // A phone left with no alerts is forgotten.
    expect(await browsers()).toBe(0)
  })

  it("needs a sign-up, the phone's secret and a real subscription", async () => {
    let res = await reminders(true)
    expect(res.status).toBe(404)
    expect((await json(res)).error).toBe(CrewProblem.SIGN_UP_FIRST)
    const id = await idOf(1)
    // On already: a refused change must leave them as they were.
    await reminders(true)
    const before = [{ topic: `volunteer-${id}`, endpoint: ENDPOINT }]
    res = await rider('POST', MY_REMINDERS_PATH, {
      endpoint: ENDPOINT,
      keys: KEYS,
      on: true,
    })
    expect(res.status).toBe(400)
    expect((await json(res)).error).toBe(CrewProblem.NO_PHONE)
    res = await reminders(true, 1, 'https://evil.example.com/push')
    expect(res.status).toBe(400)
    expect((await json(res)).error).toBe(PushProblem.SERVICE)
    expect(await topics()).toEqual(before)
    res = await rider(
      'POST',
      MY_REMINDERS_PATH,
      {
        endpoint: ENDPOINT,
        keys: {
          ...KEYS,
          // The right length, but no point on the curve: not a browser's.
          p256dh: toBase64Url(
            Uint8Array.from({ length: 65 }, (_, i) => (i ? i : 4)),
          ),
        },
        on: true,
      },
      1,
    )
    expect(res.status).toBe(400)
    expect(await topics()).toEqual(before)
  })

  it("stops them wherever they went, and moves them to the phone's new address", async () => {
    const id = await idOf(1)
    const OLD = 'https://fcm.googleapis.com/fcm/send/old-address'
    await reminders(true, 1, OLD)
    // The browser's subscription changes (a new site key, say).
    await reminders(true)
    expect(await topics()).toEqual([
      { topic: `volunteer-${id}`, endpoint: ENDPOINT },
    ])
    await reminders(true, 1, OLD)
    // Off needs no subscription at all: a blocked browser can still stop them.
    const got = await json(rider('POST', MY_REMINDERS_PATH, { on: false }, 1))
    expect(got.reminders).toBe(false)
    expect(await topics()).toEqual([])
  })

  it('stops them when the volunteer leaves the list, or is denied', async () => {
    const RACE_DAY = '2027-03-06'
    const gone = await idOf(1)
    const stays = await idOf(4)
    await reminders(true)
    // A reminder already sent them, which would stop the next one to sign
    // up (who may be given the same number) getting theirs. Someone else's,
    // and the riders' alerts, stay.
    for (const [tag, topic] of [
      [crewAlertTag(RACE_DAY, CrewReminder.AHEAD, gone), volunteerTopic(gone)],
      [
        crewAlertTag(RACE_DAY, CrewReminder.AHEAD, stays),
        volunteerTopic(stays),
      ],
      ['track', 'track'],
    ]) {
      await env.DB.prepare(
        `INSERT INTO push_alert (tag, topic, was, message, send_after, is_done)
         VALUES (?, ?, '', '{}', '', 1)`,
      )
        .bind(tag, topic)
        .run()
    }
    await rider('DELETE', MY_CREW_PATH, undefined, 1)
    expect(await topics()).toEqual([])
    expect(await browsers()).toBe(0)
    const { results: left } = await env.DB.prepare(
      'SELECT tag FROM push_alert ORDER BY id',
    ).all<{ tag: string }>()
    expect(left.map((row) => row.tag)).toEqual([
      crewAlertTag(RACE_DAY, CrewReminder.AHEAD, stays),
      'track',
    ])
    // A phone's rider alerts stay, and so does the phone.
    await idOf(3)
    await reminders(true, 3)
    await env.DB.prepare(
      `INSERT INTO push_topic (topic, endpoint) VALUES ('track', ?)`,
    )
      .bind(ENDPOINT)
      .run()
    await rider('DELETE', MY_CREW_PATH, undefined, 3)
    expect(await topics()).toEqual([{ topic: 'track', endpoint: ENDPOINT }])
    expect(await browsers()).toBe(1)
    await env.DB.prepare('DELETE FROM push_subscription').run()
    const id = await idOf(2)
    await reminders(true, 2)
    await staff('POST', denyPath(id), {})
    expect(await topics()).toEqual([])
    expect(await browsers()).toBe(0)
  })
})

describe('"Still coming?" (user, 2026-12-31)', () => {
  const say = (date: string, answer: unknown, n = 1) =>
    rider('POST', MY_ANSWER_PATH, { date, answer }, n)
  // 10 am at the track, three days before the race on March 6.
  const FIRST_REMINDER = new Date('2027-03-03T16:00:00Z')
  const KIM = { ...SARAH, firstName: 'Kim', phone: '(205) 555-0199' }

  it("takes a yes or a no, and a change, and a no isn't counted on the race's crew", async () => {
    await signUp(SARAH, 1)
    await signUp({ ...KIM, races: ['2027-03-06'] }, 2)
    now = FIRST_REMINDER
    let got = await json(say('2027-03-06', CrewAnswer.YES))
    expect(got.answers).toEqual({ '2027-03-06': CrewAnswer.YES })
    expect(got.races[0]).toMatchObject({ short: 1 })
    got = await json(say('2027-03-06', CrewAnswer.NO))
    expect(got.answers).toEqual({ '2027-03-06': CrewAnswer.NO })
    expect(got.races[0]).toMatchObject({ short: 2 })
    // Still on her races, to change her answer, and on the next one.
    expect(got.mine.races).toEqual(['2027-03-06', '2027-03-13'])
    // Each phone has its own answers.
    expect((await json(rider('GET', CREW_PATH, undefined, 2))).answers).toEqual(
      {},
    )
    expect((await json(rider('GET', CREW_PATH))).answers).toEqual({})
    // Saving her races again keeps her answer.
    await signUp(SARAH, 1)
    expect((await json(rider('GET', CREW_PATH, undefined, 1))).answers).toEqual(
      { '2027-03-06': CrewAnswer.NO },
    )
    // Until race day ends.
    now = new Date('2027-03-07T05:59:00Z')
    expect((await say('2027-03-06', CrewAnswer.YES)).status).toBe(200)
  })

  it("turns away an answer that isn't yes or no, or for a race they aren't helping at", async () => {
    await signUp({ ...SARAH, races: ['2027-03-06'] }, 1)
    await signUp(KIM, 2)
    now = FIRST_REMINDER
    const turnedAway = async (
      response: Promise<Response>,
      status: number,
      error: string,
    ) => {
      const got = await response
      expect(got.status).toBe(status)
      expect(await got.json()).toEqual({ error })
    }
    await turnedAway(say('2027-03-06', 'maybe'), 400, CrewProblem.NO_ANSWER)
    // Not before the first reminder (user's choice: "From the first reminder").
    now = new Date('2027-03-03T15:59:00Z')
    await turnedAway(
      say('2027-03-06', CrewAnswer.NO),
      400,
      CrewProblem.NOT_ASKED_YET,
    )
    now = FIRST_REMINDER
    await turnedAway(say('2027-03-06', null), 400, CrewProblem.NO_ANSWER)
    await turnedAway(say('soon', CrewAnswer.YES), 404, CrewProblem.NOT_ON_CREW)
    // Kim's race, March 13, from its own first reminder.
    now = new Date('2027-03-10T16:00:00Z')
    await turnedAway(
      say('2027-03-13', CrewAnswer.YES),
      404,
      CrewProblem.NOT_ON_CREW,
    )
    now = FIRST_REMINDER
    await turnedAway(
      say('2027-03-06', CrewAnswer.YES, 9),
      404,
      CrewProblem.NOT_ON_CREW,
    )
    await turnedAway(
      rider('POST', MY_ANSWER_PATH, { date: '2027-03-06', answer: 'yes' }),
      400,
      CrewProblem.NO_PHONE,
    )
    // A race that's off, or over.
    await staff('POST', raceStatePath('2027-03-13'), {
      state: RaceState.CANCELLED,
    })
    now = new Date('2027-03-10T16:00:00Z')
    await turnedAway(
      say('2027-03-13', CrewAnswer.YES, 2),
      404,
      CrewProblem.NOT_ON_CREW,
    )
    now = new Date('2027-03-07T06:00:00Z')
    await turnedAway(
      say('2027-03-06', CrewAnswer.YES),
      404,
      CrewProblem.NOT_ON_CREW,
    )
    // One denied answers for nobody, even with a crew row left behind.
    now = FIRST_REMINDER
    await env.DB.prepare("UPDATE volunteer SET state = 'denied'").run()
    await turnedAway(
      say('2027-03-06', CrewAnswer.YES),
      404,
      CrewProblem.NOT_ON_CREW,
    )
    const answers = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM crew WHERE answer IS NOT NULL',
    ).first<{ n: number }>()
    expect(answers?.n).toBe(0)
  })
})

describe('sign-ups follow the race schedule (user, 2026-12-30)', () => {
  it("keeps a postponed or cancelled race's crew on it, and starts its makeup empty", async () => {
    await signUp(
      { ...SARAH, races: ['2027-03-06', '2027-03-13', '2027-03-20'] },
      1,
    )
    await staff('POST', raceStatePath('2027-03-06'), {
      state: RaceState.POSTPONED,
      postponedTo: '2027-03-27',
    })
    await staff('POST', raceStatePath('2027-03-13'), {
      state: RaceState.CANCELLED,
    })
    const { mine, races } = await json(rider('GET', CREW_PATH, undefined, 1))
    // Only races still on are hers to change, or count.
    expect(mine.races).toEqual(['2027-03-20'])
    // The makeup doesn't take the crew: they may not be free that day.
    expect(
      races.find((r: { date: string }) => r.date === '2027-03-27'),
    ).toMatchObject({ name: 'Makeup race', short: 3 })
    const { volunteers } = await json(staff('GET', NEW_VOLUNTEERS_PATH))
    expect(volunteers[0].races).toEqual(['2027-03-20'])
    // Saving her races again leaves the ones off the schedule alone.
    await signUp({ ...SARAH, races: ['2027-03-20'] }, 1)
    const kept = await env.DB.prepare(
      'SELECT race_date FROM crew ORDER BY race_date',
    ).all()
    expect(kept.results.map((row) => row.race_date)).toEqual([
      '2027-03-06',
      '2027-03-13',
      '2027-03-20',
    ])
    // Put back on, its crew is back.
    await staff('POST', raceStatePath('2027-03-13'), { state: RaceState.ON })
    expect(
      (await json(rider('GET', CREW_PATH))).races.find(
        (r: { date: string }) => r.date === '2027-03-13',
      ).short,
    ).toBe(2)
    expect(
      (await json(rider('GET', CREW_PATH, undefined, 1))).mine.races,
    ).toEqual(['2027-03-13', '2027-03-20'])
  })

  describe('the crew is told when their race changes (user, 2026-12-31)', () => {
    beforeEach(() => {
      env.VAPID_KEY = SITE_KEY
    })

    /** Phone `n`'s volunteer, signed up for `races`, reminders on. */
    const helper = async (n: number, races: string[]) => {
      await signUp({ ...SARAH, races }, n)
      await reminders(true, n, `${ENDPOINT}-${n}`)
      const row = await env.DB.prepare(
        'SELECT MAX(id) AS id FROM volunteer',
      ).first<{ id: number }>()
      return row!.id
    }
    /** The crew alerts waiting to go, by tag. */
    const queued = async () =>
      Object.fromEntries(
        (
          await env.DB.prepare(
            `SELECT tag, topic, message, send_after FROM push_alert
             WHERE tag LIKE 'crew-%' AND sent_to IS NULL AND is_done = 0`,
          ).all<{ tag: string; topic: string; message: string }>()
        ).results.map((row) => [
          row.tag,
          { topic: row.topic, ...JSON.parse(row.message) },
        ]),
      )
    const setState = (date: string, state: RaceState, postponedTo?: string) =>
      staff('POST', raceStatePath(date), { state, postponedTo })
    const change = (date: string, id: number) =>
      crewAlertTag(date, CHANGE_KIND, id)

    it('tells each with reminders on, date first, after the wait an undo needs', async () => {
      const sarah = await helper(1, ['2027-03-06'])
      const kim = await helper(2, ['2027-03-06', '2027-03-13'])
      // One without reminders isn't told.
      await signUp({ ...SARAH, races: ['2027-03-06'] }, 3)
      await setState('2027-03-06', RaceState.POSTPONED, '2027-03-27')
      const alert = crewChangeAlert({
        date: '2027-03-06',
        state: RaceState.POSTPONED,
        postponedTo: '2027-03-27',
      })
      expect(await queued()).toEqual({
        [change('2027-03-06', sarah)]: {
          topic: volunteerTopic(sarah),
          ...alert,
        },
        [change('2027-03-06', kim)]: { topic: volunteerTopic(kim), ...alert },
      })
      const { results } = await env.DB.prepare(
        "SELECT DISTINCT send_after FROM push_alert WHERE tag LIKE 'crew-%'",
      ).all<{ send_after: string }>()
      expect(results).toEqual([
        { send_after: new Date(now.getTime() + 2 * 60_000).toISOString() },
      ])
      // Moved again, then put back on, before it went: nothing to say.
      await setState('2027-03-06', RaceState.POSTPONED, '2027-04-03')
      expect(Object.keys(await queued())).toHaveLength(2)
      await setState('2027-03-06', RaceState.ON)
      expect(await queued()).toEqual({})
      // Cancelled instead: Kim's other race isn't touched.
      await setState('2027-03-06', RaceState.CANCELLED)
      expect(Object.keys(await queued())).toEqual([
        change('2027-03-06', sarah),
        change('2027-03-06', kim),
      ])
      expect((await queued())[change('2027-03-06', kim)].title).toBe(
        'Race cancelled: Sat, Mar 6',
      )
    })

    /** What each volunteer still to be told will hear, by tag: its title. */
    const titles = async () =>
      Object.fromEntries(
        Object.entries(await queued()).map(([tag, alert]) => [
          tag,
          alert.title,
        ]),
      )
    /** A run sends `id`'s alert before the next change; the rest wait. */
    const sent = (id: number) =>
      env.DB.prepare(
        "UPDATE push_alert SET sent_to = 'x', is_done = 1 WHERE tag = ?",
      )
        .bind(change('2027-03-06', id))
        .run()
    const BACK_ON = 'Race back on: Sat, Mar 6'
    const CANCELLED = 'Race cancelled: Sat, Mar 6'

    it('tells each what changed since they were last told, when some already were', async () => {
      const sarah = await helper(1, ['2027-03-06'])
      const kim = await helper(2, ['2027-03-06'])
      await setState('2027-03-06', RaceState.CANCELLED)
      await sent(sarah)
      // Undone: Sarah heard it's off; Kim hasn't heard a thing.
      await setState('2027-03-06', RaceState.ON)
      expect(await titles()).toEqual({ [change('2027-03-06', sarah)]: BACK_ON })
      // Off again, before Sarah's went: she's right; Kim needs telling.
      await setState('2027-03-06', RaceState.CANCELLED)
      expect(await titles()).toEqual({ [change('2027-03-06', kim)]: CANCELLED })
      // One alert each at most, ever waiting.
      const { n } = (await env.DB.prepare(
        `SELECT COUNT(*) AS n FROM push_alert WHERE tag LIKE 'crew-%' AND sent_to IS NULL`,
      ).first<{ n: number }>())!
      expect(n).toBe(1)
    })

    it('keeps the news waiting for the rest when the same state is saved again', async () => {
      const sarah = await helper(1, ['2027-03-06'])
      const kim = await helper(2, ['2027-03-06'])
      await setState('2027-03-06', RaceState.POSTPONED, '2027-03-27')
      await sent(sarah)
      await setState('2027-03-06', RaceState.POSTPONED, '2027-03-27')
      expect(await titles()).toEqual({
        [change('2027-03-06', kim)]: 'Race postponed: Sat, Mar 6',
      })
    })

    it('tells them again when a new date is set, even months later', async () => {
      const sarah = await helper(1, ['2027-03-06'])
      await setState('2027-03-06', RaceState.POSTPONED)
      expect((await queued())[change('2027-03-06', sarah)].body).toBe(
        "Its new date isn't set yet. We'll tell you when it is.",
      )
      // It went.
      await env.DB.prepare(
        "UPDATE push_alert SET sent_to = 'phone', is_done = 1",
      ).run()
      now = new Date('2027-02-20T18:00:00Z')
      await setState('2027-03-06', RaceState.POSTPONED, '2027-05-08')
      expect((await queued())[change('2027-03-06', sarah)]).toMatchObject({
        title: 'Race postponed: Sat, Mar 6',
        body: "It's now Sat, May 8. Tap to help at the new date if you're free.",
      })
      // That one undone in time: the one that went is no reason to say more.
      await setState('2027-03-06', RaceState.POSTPONED)
      expect(await queued()).toEqual({})
    })

    it("tells a dropped makeup's crew they're off it", async () => {
      const sarah = await helper(1, ['2027-03-06'])
      await setState('2027-03-06', RaceState.POSTPONED, '2027-03-27')
      const kim = await helper(2, ['2027-03-27'])
      await env.DB.prepare('DELETE FROM push_alert').run()
      // Back on: its makeup goes, and its crew with it.
      await setState('2027-03-06', RaceState.ON)
      expect(await queued()).toEqual({
        [change('2027-03-06', sarah)]: {
          topic: volunteerTopic(sarah),
          ...crewChangeAlert({
            date: '2027-03-06',
            state: RaceState.ON,
            postponedTo: null,
          }),
        },
        [change('2027-03-27', kim)]: {
          topic: volunteerTopic(kim),
          ...makeupOffAlert('2027-03-27'),
        },
      })
    })
  })

  it('takes a removed race out of every sign-up', async () => {
    await signUp(SARAH, 1)
    await staff('DELETE', racePath('2027-03-06'))
    expect(
      (await json(rider('GET', CREW_PATH, undefined, 1))).mine.races,
    ).toEqual(['2027-03-13'])
  })
})

describe('a race lead hears when someone drops out near the day (user, 2026-12-31)', () => {
  let leadId: number
  beforeEach(async () => {
    env.VAPID_KEY = SITE_KEY
    await staff('POST', PEOPLE_PATH, {
      name: 'Chris T.',
      email: LEAD,
      role: 'lead',
    })
    const row = await env.DB.prepare('SELECT id FROM person WHERE email = ?')
      .bind(LEAD)
      .first<{ id: number }>()
    leadId = row!.id
    // March 6 has a lead; March 13 has none.
    await env.DB.prepare(
      "INSERT INTO race_lead (race_date, person_id, set_at) VALUES ('2027-03-06', ?, '')",
    )
      .bind(leadId)
      .run()
  })

  const KIM = {
    ...SARAH,
    firstName: 'Kim',
    lastName: 'Lee',
    phone: '(205) 555-0143',
  }
  /** Sarah and Kim on March 6 and 13; Sarah's id. */
  async function crew() {
    await signUp(SARAH, 1)
    await signUp(KIM, 2)
    const row = await env.DB.prepare(
      "SELECT id FROM volunteer WHERE first_name = 'Sarah'",
    ).first<{ id: number }>()
    return row!.id
  }
  /** The lead's alerts still to go. */
  const toLead = async () =>
    (
      await env.DB.prepare(
        `SELECT tag, message, send_after FROM push_alert
         WHERE topic = ? AND sent_to IS NULL AND is_done = 0`,
      )
        .bind(leadTopic(leadId))
        .all<{ tag: string; message: string; send_after: string }>()
    ).results.map((row) => ({
      tag: row.tag,
      sendAfter: row.send_after,
      ...JSON.parse(row.message),
    }))
  const expected = (sarah: number, left: number) => ({
    ...dropOutAlert('Sarah Mitchell', '2027-03-06', left),
    url: ADMIN_PATH,
    tag: AlertTag.dropOut('2027-03-06', sarah),
    sendAfter: new Date(now.getTime() + 2 * 60_000).toISOString(),
  })
  const untick = (races: string[]) => signUp({ ...SARAH, races }, 1)

  it('when they untick it in the last week, after the wait an undo needs', async () => {
    const sarah = await crew()
    // Noon, March 1: March 6 is 5 days off.
    now = new Date('2027-03-01T18:00:00Z')
    await untick(['2027-03-13'])
    expect(await toLead()).toEqual([expected(sarah, 1)])
    // Ticked again in time: nothing to say.
    await untick(['2027-03-06', '2027-03-13'])
    expect(await toLead()).toEqual([])
  })

  it('not further off than a week, nor for a race with no lead', async () => {
    await crew()
    now = new Date('2027-02-26T18:00:00Z')
    await untick(['2027-03-13'])
    now = new Date('2027-03-10T18:00:00Z')
    await untick([])
    expect(await toLead()).toEqual([])
  })

  it('not when a page from before staff put them on saves without it', async () => {
    await signUp({ ...SARAH, races: ['2027-03-13'] }, 1)
    const row = await env.DB.prepare(
      "SELECT id FROM volunteer WHERE first_name = 'Sarah'",
    ).first<{ id: number }>()
    now = new Date('2027-03-01T18:00:00Z')
    await staff('PUT', crewJobPath('2027-03-06', row!.id), {}, LEAD)
    await signUp({ ...SARAH, races: ['2027-03-13'], had: ['2027-03-13'] }, 1)
    expect(await toLead()).toEqual([])
    const { mine } = await json(rider('GET', CREW_PATH, undefined, 1))
    expect(mine.races).toEqual(['2027-03-06', '2027-03-13'])
  })

  it('a week before is still the last week', async () => {
    const sarah = await crew()
    now = new Date('2027-02-27T18:00:00Z')
    await untick(['2027-03-13'])
    expect(await toLead()).toEqual([expected(sarah, 1)])
  })

  it('when they answer "I can\'t make it", and not when they change it back in time', async () => {
    const sarah = await crew()
    // 10 am, March 3: the reminders have asked.
    now = new Date('2027-03-03T16:00:00Z')
    const answer = (answer: string) =>
      rider('POST', MY_ANSWER_PATH, { date: '2027-03-06', answer }, 1)
    await answer(CrewAnswer.NO)
    expect(await toLead()).toEqual([expected(sarah, 1)])
    await answer(CrewAnswer.YES)
    expect(await toLead()).toEqual([])
    // Kim gone too, then Sarah: nobody left.
    await rider(
      'POST',
      MY_ANSWER_PATH,
      { date: '2027-03-06', answer: CrewAnswer.NO },
      2,
    )
    await env.DB.prepare('DELETE FROM push_alert').run()
    await answer(CrewAnswer.NO)
    expect(await toLead()).toEqual([expected(sarah, 0)])
    // Unticked once they can't come anyway: not news again.
    await env.DB.prepare('DELETE FROM push_alert').run()
    await untick(['2027-03-13'])
    expect(await toLead()).toEqual([])
  })

  it("not for another race that week, nor one that's gone", async () => {
    const sarah = await crew()
    await env.DB.prepare(
      "INSERT INTO race_lead (race_date, person_id, set_at) VALUES ('2027-03-13', ?, ''), ('2026-12-20', ?, '')",
    )
      .bind(leadId, leadId)
      .run()
    await env.DB.prepare(
      "INSERT INTO crew (race_date, volunteer_id, created_at) VALUES ('2026-12-20', ?, '')",
    )
      .bind(sarah)
      .run()
    // Race day, March 6: March 13 is 7 days off, December 20 long gone.
    now = new Date('2027-03-06T16:00:00Z')
    await rider(
      'POST',
      MY_ANSWER_PATH,
      { date: '2027-03-06', answer: CrewAnswer.NO },
      1,
    )
    expect((await toLead()).map((alert) => alert.tag)).toEqual([
      AlertTag.dropOut('2027-03-06', sarah),
    ])
    await env.DB.prepare('DELETE FROM push_alert').run()
    await untick(['2027-03-06', '2027-03-13'])
    expect(await toLead()).toEqual([])
  })

  it('keeps one waiting right as they change their races, still not coming', async () => {
    const sarah = await crew()
    now = new Date('2027-03-03T16:00:00Z')
    await rider(
      'POST',
      MY_ANSWER_PATH,
      { date: '2027-03-06', answer: CrewAnswer.NO },
      1,
    )
    // Saved again, March 6 still picked: their "no" stands.
    await untick(['2027-03-06', '2027-03-13'])
    expect(await toLead()).toEqual([expected(sarah, 1)])
    await untick(['2027-03-13'])
    expect(await toLead()).toEqual([expected(sarah, 1)])
  })

  it("not to someone who can't lead races any more", async () => {
    const sarah = await crew()
    // A name kept for an operator no longer on ADMIN_EMAILS, on March 13.
    await env.DB.prepare(
      `INSERT INTO person (email, name, role, created_at)
       VALUES ('old@example.com', 'Old O.', NULL, '')`,
    ).run()
    await env.DB.prepare(
      `INSERT INTO race_lead (race_date, person_id, set_at)
       SELECT '2027-03-13', id, '' FROM person WHERE email = 'old@example.com'`,
    ).run()
    now = new Date('2027-03-06T16:00:00Z')
    await untick([])
    const { results } = await env.DB.prepare('SELECT tag FROM push_alert').all<{
      tag: string
    }>()
    expect(results.map((row) => row.tag)).toEqual([
      AlertTag.dropOut('2027-03-06', sarah),
    ])
  })

  it('to the operator, once named, as to a race lead', async () => {
    const sarah = await crew()
    const operator = await env.DB.prepare(
      `INSERT INTO person (email, name, role, created_at)
       VALUES (?, 'Marsh M.', NULL, '') RETURNING id`,
    )
      .bind(OPERATOR)
      .first<{ id: number }>()
    await env.DB.prepare(
      "INSERT INTO race_lead (race_date, person_id, set_at) VALUES ('2027-03-13', ?, '')",
    )
      .bind(operator!.id)
      .run()
    now = new Date('2027-03-10T18:00:00Z')
    await untick(['2027-03-06'])
    const { results } = await env.DB.prepare(
      'SELECT topic, tag FROM push_alert',
    ).all()
    expect(results).toEqual([
      {
        topic: leadTopic(operator!.id),
        tag: AlertTag.dropOut('2027-03-13', sarah),
      },
    ])
  })

  it('not when someone signs up in the last week', async () => {
    await signUp({ ...SARAH, races: ['2027-03-13'] }, 1)
    now = new Date('2027-03-01T18:00:00Z')
    await untick(['2027-03-06', '2027-03-13'])
    expect(await toLead()).toEqual([])
  })

  it('when they leave the list', async () => {
    const sarah = await crew()
    now = new Date('2027-03-01T18:00:00Z')
    await rider('DELETE', MY_CREW_PATH, undefined, 1)
    expect(await toLead()).toEqual([expected(sarah, 1)])
  })
})
