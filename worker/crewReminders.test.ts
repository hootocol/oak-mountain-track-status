import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { Alert } from '../shared/alerts'
import { volunteerTopic } from '../shared/crew'
import {
  CrewAnswer,
  CrewReminder,
  crewReminderAlert,
} from '../shared/crewReminders'
import { RaceState } from '../shared/track'
import { runAlerts } from './alerts'
import type { Env } from './api'
import { VolunteerState } from './crew'
import { fakeD1 } from './testing/fakeD1'
import { fakeSiteKey } from './testing/push'
import type { PushTarget } from './webPush'

/** A track time on a day in March (CST, 6 hours behind UTC). */
const at = (date: string, time: string) => {
  const [h, m] = time.split(':').map(Number)
  return new Date(Date.parse(`${date}T00:00:00Z`) + ((h + 6) * 60 + m) * 60_000)
}

const RACE = '2027-03-06'
const OTHER_RACE = '2027-03-13'
const AHEAD = '2027-03-03'
const EVENING = '2027-03-05'

let siteKey: string
let env: Env
/** What went out: to which phone, and the alert. */
let sent: (Alert & { to: string })[]

beforeAll(async () => {
  siteKey = await fakeSiteKey()
})

beforeEach(async () => {
  env = { DB: fakeD1(), VAPID_KEY: siteKey }
  sent = []
  for (const date of [RACE, OTHER_RACE])
    await env.DB.prepare(
      `INSERT INTO race (race_date, practice_start, practice_end)
       VALUES (?, '12:00', '13:30')`,
    )
      .bind(date)
      .run()
})

const run = (now: Date) =>
  runAlerts(env, {
    now: () => now,
    push: async (target: PushTarget, message: string) => {
      sent.push({ to: target.endpoint, ...JSON.parse(message) })
      return 201
    },
  })

/** A phone's address at Chrome's push service. */
const phone = (id: number) => `https://fcm.googleapis.com/fcm/send/v${id}`

/** A volunteer, on these races' crews, with reminders on their phone or not. */
async function volunteer(
  id: number,
  races: string[],
  {
    reminders = true,
    state = VolunteerState.APPROVED,
  }: { reminders?: boolean; state?: string } = {},
) {
  await env.DB.prepare(
    `INSERT INTO volunteer (id, token_hash, first_name, last_name, phone,
       show_name, state, created_at)
     VALUES (?, ?, 'Sam', 'Lee', '2055550100', 1, ?, '2027-01-01T00:00:00Z')`,
  )
    .bind(id, `hash-${id}`, state)
    .run()
  for (const date of races)
    await env.DB.prepare(
      `INSERT INTO crew (race_date, volunteer_id, created_at)
       VALUES (?, ?, '2027-01-01T00:00:00Z')`,
    )
      .bind(date, id)
      .run()
  if (reminders) {
    await env.DB.prepare(
      `INSERT INTO push_subscription (endpoint, p256dh, auth, created_at)
       VALUES (?, 'key', 'auth', '2027-01-01T00:00:00Z')`,
    )
      .bind(phone(id))
      .run()
    await env.DB.prepare(
      'INSERT INTO push_topic (topic, endpoint) VALUES (?, ?)',
    )
      .bind(volunteerTopic(id), phone(id))
      .run()
  }
}

const answer = (id: number, said: CrewAnswer) =>
  env.DB.prepare(
    'UPDATE crew SET answer = ? WHERE race_date = ? AND volunteer_id = ?',
  )
    .bind(said, RACE, id)
    .run()

const ahead = crewReminderAlert(CrewReminder.AHEAD, {
  date: RACE,
  practiceStart: '12:00',
})
const evening = crewReminderAlert(CrewReminder.EVENING, {
  date: RACE,
  practiceStart: '12:00',
})

describe("volunteers' race reminders (user, 2026-12-31)", () => {
  it("reminds each of a race's crew on their own phone, at 10 am three days before, once", async () => {
    await volunteer(1, [RACE])
    await volunteer(2, [RACE])
    await volunteer(3, [OTHER_RACE])
    await volunteer(4, [RACE], { reminders: false })
    await volunteer(5, [RACE], { state: VolunteerState.DENIED })
    await run(at(AHEAD, '09:59'))
    expect(sent).toEqual([])
    await run(at(AHEAD, '10:00'))
    expect(sent).toEqual([
      { to: phone(1), ...ahead },
      { to: phone(2), ...ahead },
    ])
    sent = []
    await run(at(AHEAD, '10:01'))
    await run(at(AHEAD, '15:00'))
    expect(sent).toEqual([])
  })

  it('reminds one who joins the crew or turns reminders on later that day', async () => {
    await volunteer(1, [RACE])
    await run(at(AHEAD, '10:00'))
    await volunteer(2, [RACE])
    sent = []
    await run(at(AHEAD, '14:00'))
    expect(sent).toEqual([{ to: phone(2), ...ahead }])
  })

  // Staff may put someone on by mistake and take them off at once (user,
  // 2027-01-01): their reminder waits as long as the alert about it does.
  it('waits for one just put on the crew to stay on it', async () => {
    await volunteer(1, [])
    await env.DB.prepare(
      'INSERT INTO crew (race_date, volunteer_id, created_at) VALUES (?, 1, ?)',
    )
      .bind(RACE, at(AHEAD, '10:29').toISOString())
      .run()
    await run(at(AHEAD, '10:30'))
    expect(sent).toEqual([])
    await run(at(AHEAD, '10:31'))
    expect(sent).toEqual([{ to: phone(1), ...ahead }])
  })

  it("doesn't wait in the window's last minutes, so none miss it", async () => {
    await volunteer(1, [])
    await env.DB.prepare(
      'INSERT INTO crew (race_date, volunteer_id, created_at) VALUES (?, 1, ?)',
    )
      .bind(RACE, at(AHEAD, '19:58').toISOString())
      .run()
    await run(at(AHEAD, '19:58'))
    expect(sent).toEqual([{ to: phone(1), ...ahead }])
  })

  it('sends nothing at night for a day that was missed', async () => {
    await volunteer(1, [RACE])
    await run(at(AHEAD, '20:00'))
    await run(at(EVENING, '21:00'))
    expect(sent).toEqual([])
  })

  it('asks "Still coming?" at 5 pm the evening before, only who hasn\'t answered', async () => {
    await volunteer(1, [RACE])
    await volunteer(2, [RACE])
    await volunteer(3, [RACE])
    await answer(2, CrewAnswer.YES)
    await answer(3, CrewAnswer.NO)
    await run(at(EVENING, '16:59'))
    expect(sent).toEqual([])
    await run(at(EVENING, '17:00'))
    expect(sent).toEqual([{ to: phone(1), ...evening }])
    sent = []
    await run(at(EVENING, '17:01'))
    expect(sent).toEqual([])
  })

  it("reminds nobody about a race that isn't on", async () => {
    await volunteer(1, [RACE])
    await env.DB.prepare('UPDATE race SET state = ? WHERE race_date = ?')
      .bind(RaceState.POSTPONED, RACE)
      .run()
    await run(at(AHEAD, '10:00'))
    await run(at(EVENING, '17:00'))
    expect(sent).toEqual([])
  })
})
