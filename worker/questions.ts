import {
  QUESTION_KEEP_DAYS,
  QUESTIONS_SHOWN,
  scrubPersonal,
  type QuestionLog,
} from '../shared/questionLog'
import { addDays, trackDate } from '../shared/trackTime'
import type { Env } from './api'

/** The first track date still kept. */
const keptFrom = (now: Date) => addDays(trackDate(now), 1 - QUESTION_KEEP_DAYS)

/** Deletes questions older than 30 days (user, 2026-12-13; COPPA). */
export async function forgetOldQuestions(env: Env, now: Date) {
  await env.DB.prepare('DELETE FROM question_asked WHERE asked_date < ?')
    .bind(keptFrom(now))
    .run()
}

/**
 * Keeps a question and Moto's answer (null when there was none) for the admin
 * page, without phone numbers or emails, and nothing about who asked.
 */
export async function keepQuestion(
  env: Env,
  now: Date,
  question: string,
  answer: string | null,
) {
  await env.DB.prepare(
    `INSERT INTO question_asked (asked_at, asked_date, question, answer)
     VALUES (?, ?, ?, ?)`,
  )
    .bind(
      // To the minute, so it can't be matched to a request in Cloudflare's logs.
      `${now.toISOString().slice(0, 16)}Z`,
      trackDate(now),
      scrubPersonal(question),
      answer === null ? null : scrubPersonal(answer),
    )
    .run()
}

/** The last 30 days' questions, newest first, and how many each day. */
export async function questionLog(env: Env, now: Date): Promise<QuestionLog> {
  const from = keptFrom(now)
  const [days, questions] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      `SELECT asked_date AS date, COUNT(*) AS asked FROM question_asked
       WHERE asked_date >= ? GROUP BY asked_date ORDER BY asked_date DESC`,
    ).bind(from),
    env.DB.prepare(
      `SELECT asked_at AS askedAt, question, answer FROM question_asked
       WHERE asked_date >= ? ORDER BY id DESC LIMIT ?`,
    ).bind(from, QUESTIONS_SHOWN),
  ])
  return {
    days: days.results as unknown as QuestionLog['days'],
    questions: questions.results as unknown as QuestionLog['questions'],
  }
}
