import {
  ASK_PATH,
  AskProblem,
  HEAR_PATH,
  HearProblem,
  MAX_HEAR,
  MAX_HISTORY,
  MAX_SPEAK,
  SPEAK_PATH,
  SpeakProblem,
  VOICE_PATH,
  questionProblem,
  trackFacts,
  type Turn,
  type VoiceStatus,
} from '../../shared/ask'
import { closureLog, type Closure } from '../../shared/closures'
import { ContentType, Header, Method, NO_STORE } from '../../shared/http'
import { OUTLOOK_DAYS } from '../../shared/outlook'
import { addDays, trackDate } from '../../shared/trackTime'
import type { Weather } from '../../shared/weather'
import type { Env } from '../api'
import { claudeAsker, claudeClient, type Asker } from '../ask'
import { aiHearer, type Hearer } from '../hear'
import { readPlanned } from '../outlook'
import { keepQuestion } from '../questions'
import { aiSpeaker, isAllowanceUsedUp, type Speaker } from '../speak'
import { otherRaces } from '../usaBmx'
import { countUse, hasRoom, type DailyUse } from './dailyUse'
import {
  Problem,
  allow,
  body,
  guardChange,
  hexDigest,
  reason,
  reply,
} from './http'
import { races } from './schedule'
import { changes, readTrack } from './status'
import { visitorOf } from './visits'

/** Questions a day (D31), each visitor's and the whole site's, to keep the bill small. */
export const ASK_LIMITS = { visitor: 20, site: 300 } as const

/** Answers read aloud a day (D31): about a cent each past Cloudflare's free allowance. */
export const SPEAK_LIMITS = { visitor: 20, site: 150 } as const

/** Times a rider talks to Moto a day (D31); a fraction of a cent each. */
export const HEAR_LIMITS = { visitor: 40, site: 400 } as const

const QUESTIONS: DailyUse = {
  table: 'ask_count',
  date: 'ask_date',
  count: 'asks',
  limits: ASK_LIMITS,
  visitorLimit: AskProblem.VISITOR_LIMIT,
  siteLimit: AskProblem.SITE_LIMIT,
}

const HEARS: DailyUse = {
  table: 'hear_count',
  date: 'hear_date',
  count: 'hears',
  limits: HEAR_LIMITS,
  visitorLimit: HearProblem.LIMIT,
  siteLimit: HearProblem.LIMIT,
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

/** How a WAV file's "RIFF" starts, in base64. */
const WAV_START = 'UklGR'

/** Room in a recording's request for what comes with the audio. */
const HEAR_ROOM = 1024

/** What Moto can do on this Worker: the test's, or the real services. */
export interface MotoServices {
  ask?: Asker
  hear?: Hearer
  speak?: Speaker
}

/** Moto's routes (D31): asking, talking and reading aloud; null for other paths. */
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
  const hearerOf = () => services.hear ?? (env.AI ? aiHearer(env.AI) : null)
  const speakerOf = () => services.speak ?? (env.AI ? aiSpeaker(env.AI) : null)
  if (path === VOICE_PATH) {
    allow(request, Method.GET)
    return reply(
      await voiceStatus(request, env, now, {
        ask: askerOf() !== null,
        hear: hearerOf() !== null,
        speak: speakerOf() !== null,
      }),
    )
  }
  if (path === ASK_PATH) {
    allow(request, Method.POST)
    guardChange(request)
    const asker = askerOf()
    if (asker === null) throw new Problem(503, AskProblem.OFF)
    return reply({ answer: await answer(request, env, now, asker, weather) })
  }
  if (path === HEAR_PATH) {
    allow(request, Method.POST)
    guardChange(request)
    const hearer = hearerOf()
    if (hearer === null) throw new Problem(503, HearProblem.OFF)
    return reply({ text: await listenTo(request, env, now, hearer) })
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
): Promise<string> {
  const { question, history } = await body(request)
  const problem = questionProblem(question)
  if (problem) throw new Problem(400, problem)
  const today = trackDate(now)
  const turns = await conversation(env, today, history)
  await countUse(QUESTIONS, request, env, today)
  const [
    track,
    raceList,
    statusChanges,
    forecastNow,
    rulebook,
    planned,
    others,
  ] = await Promise.all([
    readTrack(env, today),
    races(env, addDays(today, -ASK_DAYS_BACK)),
    changes(env),
    weather(),
    rulebookText(env),
    readPlanned(env, today, OUTLOOK_DAYS + 1),
    // Without them, Moto still answers the rest.
    otherRaces(env, today).catch((error: unknown) => {
      console.error("Other tracks' races weren't read:", reason(error))
      return null
    }),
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
  try {
    said = await ask({ facts, question: asked, rulebook, history: turns })
  } catch (error) {
    // The reason only: the question stays out of the logs.
    console.error('No answer to a question:', reason(error))
    await keepQuestion(env, now, asked, null).catch(notKept)
    throw new Problem(502, AskProblem.FAILED)
  }
  await rememberAnswer(env, today, said)
  // For the admin page; a rider's answer doesn't wait on it working.
  await keepQuestion(env, now, asked, said).catch(notKept)
  return said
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

/**
 * What a rider said, as text (D31). The recording is only passed on to be
 * turned into text, never stored or logged, as a child's voice must not be.
 */
async function listenTo(
  request: Request,
  env: Env,
  now: Date,
  hear: Hearer,
): Promise<string> {
  const { audio } = await body(request, MAX_HEAR + HEAR_ROOM)
  if (
    typeof audio !== 'string' ||
    !audio.startsWith(WAV_START) ||
    audio.length > MAX_HEAR
  ) {
    throw new Problem(400, HearProblem.AUDIO)
  }
  await countUse(HEARS, request, env, trackDate(now))
  let text: string
  try {
    text = await hear(audio)
  } catch (error) {
    // The reason only: what was said stays out of the logs.
    console.error("Couldn't hear a rider:", reason(error))
    if (isAllowanceUsedUp(error)) await noteUsedUp(env, now)
    throw new Problem(502, HearProblem.FAILED)
  }
  if (text === '') throw new Problem(422, HearProblem.NOTHING)
  return text
}

/** A one-way code for an answer, so it can be known again without keeping it. */
const answerHash = (text: string) => hexDigest(text.trim())

/** Keeping a question for the admin page failed: the reason only, never the question. */
const notKept = (error: unknown) =>
  console.error("A question couldn't be kept:", reason(error))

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
    console.error("Couldn't read an answer aloud:", reason(error))
    if (isAllowanceUsedUp(error)) await noteUsedUp(env, now)
    throw new Problem(502, SpeakProblem.FAILED)
  }
}

/** The day by UTC, which is when Workers AI's free allowance starts again. */
const utcDate = (now: Date) => now.toISOString().slice(0, 10)

/**
 * Notes that Workers AI turned the site away for today's allowance (D31). A
 * failure here is only logged: the rider still hears why nothing came back.
 */
async function noteUsedUp(env: Env, now: Date) {
  const day = utcDate(now)
  try {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM ai_used_up WHERE used_date <> ?').bind(day),
      env.DB.prepare(
        'INSERT OR IGNORE INTO ai_used_up (used_date) VALUES (?)',
      ).bind(day),
    ])
  } catch (error) {
    console.error("Couldn't note the AI allowance used up:", reason(error))
  }
}

/**
 * Whether asking out loud and Talk to Moto can work for this visitor right
 * now (D31), so the page offers only what works: what's switched on, today's
 * limits not reached, and Workers AI not out of today's allowance.
 */
async function voiceStatus(
  request: Request,
  env: Env,
  now: Date,
  on: { ask: boolean; hear: boolean; speak: boolean },
): Promise<VoiceStatus> {
  const off = { hear: false, talk: false }
  if (!on.ask || !on.hear) return off
  const usedUp = await env.DB.prepare(
    'SELECT 1 AS found FROM ai_used_up WHERE used_date = ?',
  )
    .bind(utcDate(now))
    .first()
  if (usedUp !== null) return off
  const today = trackDate(now)
  const visitor = await visitorOf(request, env, today)
  const [asks, hears, reads] = await Promise.all(
    [QUESTIONS, HEARS, READS].map((use) => hasRoom(use, env, today, visitor)),
  )
  const hear = asks && hears
  return { hear, talk: hear && on.speak && reads }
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
