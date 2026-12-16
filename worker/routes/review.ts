import { noteError } from '../siteErrors'
import { adminRoute } from '../../shared/apiPaths'
import {
  DAY_NOTE_PATH,
  FORECAST_CHANGE_PATH,
  FORECAST_DECISION_PATH,
  FORECAST_REVIEW_PATH,
  changeIssue,
  isChangeDecision,
  changeProblem,
  REVIEW_BODY_MAX,
  REVIEW_DAYS,
  ReviewProblem,
  noteProblem,
  reviewDaysText,
  reviewerText,
  turnsProblem,
  type DayNote,
  type ReviewDay,
  type ReviewTurn,
} from '../../shared/forecastReview'
import { Happened } from '../../shared/forecastAccuracy'
import { Method } from '../../shared/http'
import type { OutlookKind } from '../../shared/outlook'
import { RULES_IN_WORDS, type OpenChance } from '../../shared/trackDrying'
import { addDays, isTrackDate, trackDate } from '../../shared/trackTime'
import { statusHappenings } from '../accuracy'
import type { Env } from '../api'
import { NotWaiting, type GitHub } from '../github'
import type { Reviewer } from '../review'
import { Problem, allow, body, reply } from './http'

const NOTE_ROUTE = adminRoute(DAY_NOTE_PATH)
const REVIEW_ROUTE = adminRoute(FORECAST_REVIEW_PATH)
const DECISION_ROUTE = adminRoute(FORECAST_DECISION_PATH)
const CHANGE_ROUTE = adminRoute(FORECAST_CHANGE_PATH)

/** Claude's suggestions, and GitHub for the changes agreed and how they're going; null when not set up. */
export interface ReviewHelpers {
  review: Reviewer | null
  github: GitHub | null
}

/**
 * The operator's notes on days, Claude's suggestions for the forecast's
 * rules, and the changes agreed, sent to GitHub (user, 2026-12-14); null for
 * any other address.
 */
export async function reviewAdmin(
  request: Request,
  env: Env,
  now: Date,
  route: string,
  { review, github }: ReviewHelpers,
): Promise<Response | null> {
  const today = trackDate(now)
  if (route === NOTE_ROUTE) {
    allow(request, Method.GET, Method.POST)
    if (request.method === Method.GET) return reply(await noteOn(env, today))
    const { date, note } = await body(request)
    if (!isTrackDate(date) || date > today || date < firstDay(today))
      throw new Problem(400, ReviewProblem.BAD_DATE)
    const problem = noteProblem(note)
    if (problem) throw new Problem(400, problem)
    return reply(await keepNote(env, now, date, String(note).trim()))
  }
  if (route === REVIEW_ROUTE) {
    allow(request, Method.POST)
    const { turns } = await body(request, REVIEW_BODY_MAX)
    const problem = turnsProblem(turns)
    if (problem) throw new Problem(400, problem)
    if (!review) throw new Problem(503, ReviewProblem.NOT_SET_UP)
    const days = reviewDaysText(await reviewDays(env, today), today)
    try {
      const text = await review({
        rules: RULES_IN_WORDS,
        days,
        turns: turns as ReviewTurn[],
      })
      const kept = reviewerText(text)
      // A list cut short would deploy less than it shows.
      if (kept === null) throw new Problem(502, ReviewProblem.LIST_TOO_LONG)
      return reply({ text: kept })
    } catch (error) {
      if (error instanceof Problem) throw error
      await noteError(env, 'No forecast review:', error)
      throw new Problem(502, ReviewProblem.FAILED)
    }
  }
  if (route === CHANGE_ROUTE) {
    allow(request, Method.GET, Method.POST)
    if (request.method === Method.GET) {
      if (!github) throw new Problem(503, ReviewProblem.NOT_SET_UP)
      try {
        return reply({ changes: await github.changes() })
      } catch (error) {
        await noteError(env, "The changes weren't read:", error)
        throw new Problem(502, ReviewProblem.NOT_FOLLOWED)
      }
    }
    const { turns } = await body(request, REVIEW_BODY_MAX)
    const problem = changeProblem(turns)
    if (problem) throw new Problem(400, problem)
    if (!github) throw new Problem(503, ReviewProblem.NOT_SET_UP)
    try {
      return reply(await github.file(changeIssue(turns as ReviewTurn[], today)))
    } catch (error) {
      await noteError(env, 'The change went nowhere:', error)
      throw new Problem(502, ReviewProblem.NOT_FILED)
    }
  }
  if (route === DECISION_ROUTE) {
    allow(request, Method.POST)
    const { number, decision } = await body(request)
    if (
      !Number.isInteger(number) ||
      Number(number) < 1 ||
      !isChangeDecision(decision)
    )
      throw new Problem(400, ReviewProblem.BAD_DECISION)
    if (!github) throw new Problem(503, ReviewProblem.NOT_SET_UP)
    try {
      return reply(await github.decide(Number(number), decision))
    } catch (error) {
      if (error instanceof NotWaiting)
        throw new Problem(409, ReviewProblem.NOT_WAITING)
      await noteError(env, "The decision didn't reach GitHub:", error)
      throw new Problem(502, ReviewProblem.NOT_DECIDED)
    }
  }
  return null
}

/** The first day the review reads, and a note can be left on. */
const firstDay = (today: string) => addDays(today, 1 - REVIEW_DAYS)

async function noteOn(env: Env, date: string): Promise<DayNote> {
  const row = await env.DB.prepare(
    'SELECT note FROM day_note WHERE day_date = ?',
  )
    .bind(date)
    .first<{ note: string }>()
  return { date, note: row?.note ?? null }
}

/** Keeps a day's note, or (empty) takes it away. */
async function keepNote(
  env: Env,
  now: Date,
  date: string,
  note: string,
): Promise<DayNote> {
  if (note === '') {
    await env.DB.prepare('DELETE FROM day_note WHERE day_date = ?')
      .bind(date)
      .run()
    return { date, note: null }
  }
  await env.DB.prepare(
    `INSERT INTO day_note (day_date, note, noted_at) VALUES (?1, ?2, ?3)
     ON CONFLICT (day_date) DO UPDATE SET note = ?2, noted_at = ?3`,
  )
    .bind(date, note, now.toISOString())
    .run()
  return { date, note }
}

/**
 * The days the review reads, oldest first: each the morning check logged or
 * the operator left a note on, with what happened.
 */
async function reviewDays(env: Env, today: string): Promise<ReviewDay[]> {
  const from = firstDay(today)
  const [rows, happened] = await Promise.all([
    env.DB.prepare(
      `SELECT d.day_date, t.rain_in, t.night_rain_in, t.high_f, t.sun_hours,
         t.wind_mph, t.chance,
         t.why, t.ahead_forecast, n.note
       FROM (SELECT day_date FROM track_day WHERE day_date BETWEEN ?1 AND ?2
             UNION SELECT day_date FROM day_note WHERE day_date BETWEEN ?1 AND ?2) d
       LEFT JOIN track_day t ON t.day_date = d.day_date
       LEFT JOIN day_note n ON n.day_date = d.day_date
       ORDER BY d.day_date`,
    )
      .bind(from, today)
      .all<{
        day_date: string
        rain_in: number | null
        night_rain_in: number | null
        high_f: number | null
        sun_hours: number | null
        wind_mph: number | null
        chance: OpenChance | null
        why: string | null
        ahead_forecast: OutlookKind | null
        note: string | null
      }>(),
    statusHappenings(env, from, today),
  ])
  // A day closed for track work says nothing about the weather: Claude
  // doesn't see it, nor its note (user, 2026-12-15).
  return rows.results
    .filter((row) => happened.get(row.day_date) !== Happened.WORK)
    .map((row) => ({
      date: row.day_date,
      rainIn: row.rain_in,
      nightRainIn: row.night_rain_in,
      highF: row.high_f,
      sunHours: row.sun_hours,
      windMph: row.wind_mph,
      morning: row.chance,
      why: row.why,
      dayBefore: row.ahead_forecast,
      happened: happened.get(row.day_date) ?? null,
      note: row.note,
    }))
}
