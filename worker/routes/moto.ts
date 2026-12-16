import { noteError } from '../siteErrors'
import {
  ASK_PATH,
  AskProblem,
  MAX_HISTORY,
  MAX_SPEAK,
  SPEAK_PATH,
  SpeakProblem,
  questionProblem,
  trackFacts,
  type AskAnswer,
  type RiderPointsLink,
  type Turn,
} from '../../shared/ask'
import { closureLog, type Closure } from '../../shared/closures'
import { ContentType, Header, Method, NO_STORE } from '../../shared/http'
import { OUTLOOK_DAYS } from '../../shared/outlook'
import { addDays, trackDate } from '../../shared/trackTime'
import type { Weather } from '../../shared/weather'
import type { Env } from '../api'
import { claudeAsker, claudeClient, type Asker } from '../ask'
import { readPlanned } from '../outlook'
import { POINTS_LOOKUP, lookUpPoints } from '../pointsLookup'
import { NEAR_LOOKUP, lookUpRacesNear } from '../racesNearLookup'
import { knownTracks } from '../usaBmxTracks'
import { lessonsForMoto } from '../motoLessons'
import { keepQuestion } from '../questions'
import { aiSpeaker, type Speaker } from '../speak'
import { otherRaces } from '../usaBmx'
import { countUse, type DailyUse } from './dailyUse'
import { Problem, allow, body, guardChange, hexDigest, reply } from './http'
import { races } from './schedule'
import { changes, readTrack } from './status'

/** Questions a day (D31), each visitor's and the whole site's, to keep the bill small. */
export const ASK_LIMITS = { visitor: 20, site: 300 } as const

/** Answers read aloud a day (D31): about a cent each past Cloudflare's free allowance. */
export const SPEAK_LIMITS = { visitor: 20, site: 150 } as const

const QUESTIONS: DailyUse = {
  table: 'ask_count',
  date: 'ask_date',
  count: 'asks',
  limits: ASK_LIMITS,
  visitorLimit: AskProblem.VISITOR_LIMIT,
  siteLimit: AskProblem.SITE_LIMIT,
}

const READS: DailyUse = {
  table: 'read_count',
  date: 'read_date',
  count: 'reads',
  limits: SPEAK_LIMITS,
  visitorLimit: SpeakProblem.LIMIT,
  siteLimit: SpeakProblem.LIMIT,
}

/** Questions can be about races this far back, such as "when was the last race?". */
const ASK_DAYS_BACK = 365

/** What Moto can do on this Worker: the test's, or the real services. */
export interface MotoServices {
  ask?: Asker
  speak?: Speaker
}

/** Moto's routes (D31): asking and reading aloud; null for other paths. */
export async function motoRoute(
  request: Request,
  env: Env,
  path: string,
  now: Date,
  services: MotoServices,
  weather: () => Promise<Weather | null>,
): Promise<Response | null> {
  const askerOf = () =>
    services.ask ??
    (env.ANTHROPIC_API_KEY
      ? claudeAsker(claudeClient(env.ANTHROPIC_API_KEY))
      : null)
  const speakerOf = () => services.speak ?? (env.AI ? aiSpeaker(env.AI) : null)
  if (path === ASK_PATH) {
    allow(request, Method.POST)
    guardChange(request)
    const asker = askerOf()
    if (asker === null) throw new Problem(503, AskProblem.OFF)
    return reply(await answer(request, env, now, asker, weather))
  }
  if (path === SPEAK_PATH) {
    allow(request, Method.POST)
    guardChange(request)
    const speaker = speakerOf()
    if (speaker === null) throw new Problem(503, SpeakProblem.OFF)
    return await readAloud(request, env, now, speaker)
  }
  return null
}

/**
 * A rider's question (D31), answered from what the site knows right now, the
 * operator's guide and the USA BMX rulebook.
 */
async function answer(
  request: Request,
  env: Env,
  now: Date,
  ask: Asker,
  weather: () => Promise<Weather | null>,
): Promise<AskAnswer> {
  const { question, history } = await body(request)
  const problem = questionProblem(question)
  if (problem) throw new Problem(400, problem)
  const today = trackDate(now)
  const turns = await conversation(env, today, history)
  const visitor = await countUse(QUESTIONS, request, env, today)
  // Every browser on the site adds its Origin; a careless script doesn't.
  const asker = {
    visitor,
    fromSite:
      request.headers.get(Header.ORIGIN) === new URL(request.url).origin,
  }
  const [
    track,
    raceList,
    statusChanges,
    forecastNow,
    rulebook,
    planned,
    others,
    lessons,
  ] = await Promise.all([
    readTrack(env, today),
    races(env, addDays(today, -ASK_DAYS_BACK)),
    changes(env),
    weather(),
    rulebookText(env),
    readPlanned(env, today, OUTLOOK_DAYS + 1),
    // Without them, Moto still answers the rest.
    otherRaces(env, today).catch(async (error: unknown) => {
      await noteError(env, "Other tracks' races weren't read:", error)
      return null
    }),
    // What the operator taught Moto; none if they can't be read.
    lessonsForMoto(env),
  ])
  const facts = trackFacts({
    now,
    status: track.status,
    races: raceList,
    practice: track.practice,
    closures: recentClosures(closureLog(statusChanges), now),
    weather: forecastNow,
    planned,
    otherRaces: others,
  })
  const asked = String(question).trim()
  let said: string
  // The last rider Moto found, for a button to their card (D44).
  let riderPoints: RiderPointsLink | null = null
  let tracks: ReturnType<typeof knownTracks> | undefined
  try {
    said = await ask({
      facts,
      question: asked,
      rulebook,
      history: turns,
      lessons,
      lookups: [
        {
          ...POINTS_LOOKUP,
          run: async (input: unknown) => {
            const found = await lookUpPoints(env, input, today)
            riderPoints = found.riderPoints ?? riderPoints
            return found.text
          },
        },
        {
          ...NEAR_LOOKUP,
          // The track list is read only when Moto asks, once a question.
          run: async (input: unknown) =>
            lookUpRacesNear(input, today, {
              races: raceList,
              otherRaces: others,
              tracks: await (tracks ??= knownTracks(env)),
            }),
        },
        // A lookup that fails is kept for the admin page; Moto answers without it.
      ].map((lookup) => ({
        ...lookup,
        run: (input: unknown) =>
          lookup.run(input).catch(async (error: unknown) => {
            await noteError(
              env,
              `Moto's ${lookup.tool.name} lookup failed:`,
              error,
            )
            throw error
          }),
      })),
    })
  } catch (error) {
    // The reason only: the question stays out of the logs.
    await noteError(env, 'No answer to a question:', error)
    await keepQuestion(env, now, asked, null, asker).catch(notKept(env))
    throw new Problem(502, AskProblem.FAILED)
  }
  await rememberAnswer(env, today, said)
  // For the admin page; a rider's answer doesn't wait on it working.
  await keepQuestion(env, now, asked, said, asker).catch(notKept(env))
  return riderPoints ? { answer: said, riderPoints } : { answer: said }
}

/**
 * The conversation a question brings with it (D31): the last few turns, each
 * answer one Moto gave, so nobody can put words in Moto's mouth.
 */
async function conversation(
  env: Env,
  today: string,
  history: unknown,
): Promise<Turn[]> {
  if (history === undefined) return []
  const wrong = () => new Problem(400, AskProblem.HISTORY)
  if (!Array.isArray(history) || history.length > MAX_HISTORY) throw wrong()
  const turns = history.map((turn: unknown) => {
    const { question, answer } = (turn ?? {}) as Record<string, unknown>
    if (questionProblem(question) || typeof answer !== 'string') throw wrong()
    return { question: String(question).trim(), answer: answer.trim() }
  })
  const known = await Promise.all(
    turns.map((turn) => isMotosAnswer(env, today, turn.answer)),
  )
  if (!known.every(Boolean)) throw wrong()
  return turns
}

/** A one-way code for an answer, so it can be known again without keeping it. */
const answerHash = (text: string) => hexDigest(text.trim())

/** Keeping a question for the admin page failed: the reason only, never the question. */
const notKept = (env: Env) => (error: unknown) =>
  noteError(env, "A question couldn't be kept:", error)

/** Notes an answer as Moto's, for reading aloud today and tomorrow. */
async function rememberAnswer(env: Env, today: string, text: string) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM answer_given WHERE answer_date < ?').bind(
      addDays(today, -1),
    ),
    env.DB.prepare(
      'INSERT OR IGNORE INTO answer_given (answer_date, hash) VALUES (?, ?)',
    ).bind(today, await answerHash(text)),
  ])
}

/** Whether Moto gave this answer today or yesterday (past midnight, still on screen). */
async function isMotosAnswer(env: Env, today: string, text: string) {
  const found = await env.DB.prepare(
    'SELECT 1 AS found FROM answer_given WHERE answer_date >= ? AND hash = ?',
  )
    .bind(addDays(today, -1), await answerHash(text))
    .first()
  return found !== null
}

/** An answer read aloud in Moto's voice (D31): MP3, as it's made. */
async function readAloud(
  request: Request,
  env: Env,
  now: Date,
  speak: Speaker,
): Promise<Response> {
  const { text } = await body(request)
  const words = typeof text === 'string' ? text.trim() : ''
  if (words === '' || words.length > MAX_SPEAK) {
    throw new Problem(400, SpeakProblem.TEXT)
  }
  const today = trackDate(now)
  if (!(await isMotosAnswer(env, today, words))) {
    throw new Problem(403, SpeakProblem.UNKNOWN)
  }
  // Counted before the voice is made, so a read that fails still counts.
  await countUse(READS, request, env, today)
  try {
    return new Response(await speak(words), {
      headers: {
        [Header.CONTENT_TYPE]: ContentType.MP3,
        [Header.CACHE_CONTROL]: NO_STORE,
      },
    })
  } catch (error) {
    // The reason only: the answer stays out of the logs.
    await noteError(env, "Couldn't read an answer aloud:", error)
    throw new Problem(502, SpeakProblem.FAILED)
  }
}

/**
 * The closures that ended in the last ASK_DAYS_BACK days, newest first, and always the
 * latest: enough for "when was it last closed?" without a list that grows
 * every year.
 */
function recentClosures(closures: Closure[], now: Date): Closure[] {
  const since = new Date(
    now.getTime() - ASK_DAYS_BACK * 24 * 60 * 60 * 1000,
  ).toISOString()
  return closures.filter(
    (closure, i) => i === 0 || closure.to === null || closure.to >= since,
  )
}

/** The newest edition of the USA BMX rulebook, or null when none is loaded. */
async function rulebookText(env: Env): Promise<string | null> {
  const { results } = await env.DB.prepare(
    `SELECT body FROM rulebook_part
     WHERE edition = (SELECT MAX(edition) FROM rulebook_part) ORDER BY part`,
  ).all<{ body: string }>()
  return results.length ? results.map((r) => r.body).join('') : null
}
