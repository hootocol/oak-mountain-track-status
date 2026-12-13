import { beforeEach, describe, expect, it } from 'vitest'
import { ASK_PATH } from '../shared/ask'
import { QUESTIONS_PATH } from '../shared/questionLog'
import { handle, type Deps, type Env } from './api'
import { forgetOldQuestions } from './questions'
import { fakeD1 } from './testing/fakeD1'

const SITE = 'http://localhost:5173'
// Noon at the track on Friday, December 18, 2026.
const NOW = new Date('2026-12-18T18:00:00Z')

let env: Env
let now: Date
let reply: () => Promise<string>
const deps = (): Deps => ({
  now: () => now,
  ask: () => reply(),
  weather: async () => null,
})

beforeEach(() => {
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
  now = NOW
  reply = async () => 'Saturday, December 19.'
})

const ask = (question: unknown) =>
  handle(
    new Request(SITE + ASK_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
    }),
    env,
    deps(),
  )

// oxlint-disable-next-line typescript/no-explicit-any
const log = async (): Promise<any> => {
  const response = await handle(new Request(SITE + QUESTIONS_PATH), env, deps())
  expect(response.status).toBe(200)
  return response.json()
}

describe("Moto's questions on the admin page (user, 2026-12-13)", () => {
  it('keeps each question and its answer, newest first, counted by day', async () => {
    await ask('When is the next race?')
    // Kept to the minute only, so it can't be matched to a request's log.
    now = new Date('2026-12-19T15:00:42.123Z')
    reply = async () => 'Line one.\n- A\n- B'
    await ask('  Which nationals are near?  ')
    expect(await log()).toEqual({
      days: [
        { date: '2026-12-19', asked: 1 },
        { date: '2026-12-18', asked: 1 },
      ],
      questions: [
        {
          askedAt: '2026-12-19T15:00Z',
          question: 'Which nationals are near?',
          answer: 'Line one.\n- A\n- B',
        },
        {
          askedAt: '2026-12-18T18:00Z',
          question: 'When is the next race?',
          answer: 'Saturday, December 19.',
        },
      ],
    })
  })

  it('takes out phone numbers and emails before keeping it', async () => {
    reply = async () => 'Call 205-555-1234.'
    await ask('Text me at 205-555-1234 or a@b.com')
    const [kept] = (await log()).questions
    expect(kept.question).toBe('Text me at [phone] or [email]')
    expect(kept.answer).toBe('Call [phone].')
  })

  it("keeps a question Moto couldn't answer, without an answer", async () => {
    reply = async () => {
      throw new Error('busy')
    }
    expect((await ask('Is it open?')).status).toBe(502)
    expect((await log()).questions).toEqual([
      { askedAt: '2026-12-18T18:00Z', question: 'Is it open?', answer: null },
    ])
  })

  it("doesn't keep a question that was turned away", async () => {
    expect((await ask('')).status).toBe(400)
    expect((await ask('x'.repeat(301))).status).toBe(400)
    expect(await log()).toEqual({ days: [], questions: [] })
  })

  it('forgets questions after 30 days', async () => {
    now = new Date('2026-11-18T18:00:00Z')
    await ask('Old one?')
    now = new Date('2026-11-19T18:00:00Z')
    await ask('Newer one?')
    now = NOW
    // The 30 days up to Dec 18 start Nov 19: Nov 18's is gone, even before it's deleted.
    expect((await log()).questions.map((q: any) => q.question)).toEqual([
      'Newer one?',
    ])
    await forgetOldQuestions(env, NOW)
    const rows = await env.DB.prepare(
      'SELECT question FROM question_asked',
    ).all()
    expect(rows.results).toEqual([{ question: 'Newer one?' }])
  })

  it('shows the newest 500, and still counts them all', async () => {
    const insert = env.DB.prepare(
      `INSERT INTO question_asked (asked_at, asked_date, question, answer)
       VALUES ('2026-12-18T17:00Z', '2026-12-18', ?, 'Yes.')`,
    )
    await env.DB.batch(
      Array.from({ length: 501 }, (_, i) => insert.bind(`Question ${i}?`)),
    )
    const { days, questions } = await log()
    expect(days).toEqual([{ date: '2026-12-18', asked: 501 }])
    expect(questions).toHaveLength(500)
    expect(questions[0].question).toBe('Question 500?')
  })

  it("answers the rider even when the question can't be kept", async () => {
    await env.DB.prepare('DROP TABLE question_asked').run()
    const response = await ask('When is the next race?')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ answer: 'Saturday, December 19.' })
  })

  it('is for signed-in admins only', async () => {
    await ask('When is the next race?')
    env = { ...env, DEV_ADMIN_EMAIL: undefined }
    const response = await handle(
      new Request(SITE + QUESTIONS_PATH),
      env,
      deps(),
    )
    expect(response.status).toBe(403)
    expect(await response.text()).not.toContain('next race')
  })
})
