import { PEOPLE_SHOWN, type MotoPerson, type MotoUse } from '../shared/motoUse'
import type { AskedQuestion } from '../shared/questionLog'
import { trackDate } from '../shared/trackTime'
import type { Env } from './api'
import { ASK_LIMITS, askLimits } from './motoLimits'

/**
 * Who used Moto today, those who asked most first (user, 2026-12-15): how
 * many questions each, when, whether they also opened the site, and whether
 * the questions came from its own page. A person is only "Person 1" and so
 * on; the day's visitor codes never leave the Worker.
 */
export async function motoUse(env: Env, now: Date): Promise<MotoUse> {
  const today = trackDate(now)
  const [site, people] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      'SELECT COALESCE(SUM(asks), 0) AS asks FROM ask_count WHERE ask_date = ?',
    ).bind(today),
    env.DB.prepare(
      `SELECT a.visitor AS visitor, a.asks AS asks,
              COALESCE(v.visits, 0) AS visits
       FROM ask_count a
       LEFT JOIN visitor_day v ON v.visit_date = a.ask_date AND v.visitor = a.visitor
       WHERE a.ask_date = ?
       ORDER BY a.asks DESC, a.visitor
       LIMIT ?`,
    ).bind(today, PEOPLE_SHOWN),
  ])
  const rows = people.results as {
    visitor: string
    asks: number
    visits: number
  }[]
  const asked = rows.length
    ? await env.DB.prepare(
        `SELECT asker, asked_at AS askedAt, question, answer, from_site AS fromSite
         FROM question_asked
         WHERE asked_date = ? AND asker IN (${rows.map(() => '?').join(', ')})
         ORDER BY id`,
      )
        .bind(today, ...rows.map((row) => row.visitor))
        .all<AskedQuestion & { asker: string; fromSite: number | null }>()
    : { results: [] }
  // Each person's questions, by their code: one pass, not one query each.
  const byAsker = new Map<string, (typeof asked.results)[number][]>()
  for (const question of asked.results) {
    const theirs = byAsker.get(question.asker) ?? []
    theirs.push(question)
    byAsker.set(question.asker, theirs)
  }
  return {
    limits: await askLimits(env, today),
    usual: { ...ASK_LIMITS },
    siteAsks: Number((site.results[0] as { asks: number }).asks),
    people: rows.map((row, i): MotoPerson => {
      const theirs = byAsker.get(row.visitor) ?? []
      return {
        label: `Person ${i + 1}`,
        asks: row.asks,
        questions: theirs.map(({ askedAt, question, answer }) => ({
          askedAt,
          question,
          answer,
        })),
        visits: row.visits,
        notFromSite: theirs.filter((q) => q.fromSite === 0).length,
      }
    }),
  }
}
