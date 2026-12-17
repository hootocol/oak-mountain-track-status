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
  type SheetReply,
  type Turn,
} from '../../shared/ask'
import {
  MAX_PHOTO,
  MAX_SHEETS,
  MAX_SHEET_TEXT,
  SHEET_PATH,
  SheetProblem,
  describeSheet,
  raceOfSheet,
  sentSheet,
  sheetDoubts,
  type SheetClass,
  type SheetWanted,
} from '../../shared/motoSheets'
import { closureLog, type Closure } from '../../shared/closures'
import { ContentType, Header, Method, NO_STORE } from '../../shared/http'
import { OUTLOOK_DAYS } from '../../shared/outlook'
import { addDays, trackDate } from '../../shared/trackTime'
import type { Weather } from '../../shared/weather'
import type { Env } from '../api'
import { claudeAsker, claudeClient, type Asker } from '../ask'
import {
  READ_TIMEOUT_MS,
  SHEET_ASKED,
  SHEET_REQUEST,
  claudeReader,
  sheetName,
  type SheetReader,
} from '../motoSheets'
import { readPlanned } from '../outlook'
import { POINTS_LOOKUP, lookUpPoints } from '../pointsLookup'
import { NEAR_LOOKUP, lookUpRacesNear } from '../racesNearLookup'
import { knownTracks } from '../usaBmxTracks'
import { lessonsForMoto } from '../motoLessons'
import { keepQuestion } from '../questions'
import { aiSpeaker, type Speaker } from '../speak'
import { otherRaces } from '../usaBmx'
import { countUse, type DailyUse } from './dailyUse'
import {
  MAX_BODY,
  Problem,
  allow,
  body,
  guardChange,
  hexDigest,
  reply,
} from './http'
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
  /** Reads photos of moto sheets (user, 2026-12-16). */
  readSheet?: SheetReader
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
  if (path === SHEET_PATH) {
    allow(request, Method.POST)
    guardChange(request)
    const asker = askerOf()
    const reader =
      services.readSheet ??
      (env.ANTHROPIC_API_KEY
        ? claudeReader(claudeClient(env.ANTHROPIC_API_KEY, READ_TIMEOUT_MS))
        : null)
    if (asker === null || reader === null)
      throw new Problem(503, AskProblem.OFF)
    return reply(await sheetAnswer(request, env, now, asker, reader, weather))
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
  const { question, history, sheets } = await body(request, WITH_SHEETS)
  const problem = questionProblem(question)
  if (problem) throw new Problem(400, problem)
  const today = trackDate(now)
  const turns = await conversation(env, today, history)
  const carried = sheetsOf(sheets)
  if (carried.length > MAX_SHEETS) throw new Problem(400, AskProblem.HISTORY)
  await checkSheets(env, today, carried)
  return answered(request, env, now, ask, weather, {
    asked: String(question).trim(),
    turns,
    sheets: carried,
    sheetJustSent: false,
  })
}

/** A question, checked and ready: what Moto is asked. */
interface Asking {
  asked: string
  turns: Turn[]
  sheets: string[]
  sheetJustSent: boolean
  /** Who asked, when already counted toward the day's limits: a photo is, before it's read. */
  visitor?: string
}

/** Moto's answer to a question, counted toward the day's limits and kept for the admin page. */
async function answered(
  request: Request,
  env: Env,
  now: Date,
  ask: Asker,
  weather: () => Promise<Weather | null>,
  { asked, turns, sheets, sheetJustSent, visitor: counted }: Asking,
): Promise<AskAnswer> {
  const today = trackDate(now)
  const visitor = counted ?? (await countUse(QUESTIONS, request, env, today))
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
  let said: string
  // The last rider Moto found, for a button to their card (D44).
  let riderPoints: RiderPointsLink | null = null
  let tracks: ReturnType<typeof knownTracks> | undefined
  // The moto sheet Moto asked for a photo of, if it did (user, 2026-12-16).
  let sheetWanted: SheetWanted | null = null
  try {
    said = await ask({
      facts,
      question: asked,
      rulebook,
      history: turns,
      lessons,
      sheets,
      sheetJustSent,
      lookups: [
        {
          ...SHEET_REQUEST,
          run: async (input: unknown) => {
            sheetWanted = { name: sheetName(input) }
            return SHEET_ASKED
          },
        },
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
  // Set by the lookups as Moto went: the checker can't see that.
  const link = riderPoints as RiderPointsLink | null
  const wanted = sheetWanted as SheetWanted | null
  // So a photo is taken only of the sheet Moto asked for.
  if (wanted) await rememberAnswer(env, today, sheetAsked(wanted, said))
  // For the admin page; a rider's answer doesn't wait on it working.
  await keepQuestion(env, now, asked, said, asker).catch(notKept(env))
  return {
    answer: said,
    ...(link && { riderPoints: link }),
    ...(wanted && { sheetWanted: wanted }),
  }
}

/** What's remembered of an answer that asked for a sheet, to check a photo against. */
const sheetAsked = ({ name }: SheetWanted, answer: string) =>
  `sheet\n${name ?? ''}\n${answer.trim()}`

/** What's remembered of a photo read in doubt, so only it is read again with care. */
const inDoubt = (photoCode: string) => `careful\n${photoCode}`

/** A question's body, with room for every sheet a conversation may carry. */
const WITH_SHEETS = MAX_BODY + MAX_SHEETS * MAX_SHEET_TEXT

/** What's remembered of a sheet read here, so only those are carried on. */
const sheetKept = (text: string) => `read\n${text}`

/**
 * Sheets are carried only as read here, like the answers before them, so
 * nobody can hand Moto words of their own as a sheet (review, 2026-12-16).
 */
async function checkSheets(env: Env, today: string, sheets: string[]) {
  const known = await Promise.all(
    sheets.map((sheet) => isMotosAnswer(env, today, sheetKept(sheet))),
  )
  if (!known.every(Boolean)) throw new Problem(400, AskProblem.HISTORY)
}

/** The sheets a conversation carries; any that aren't text, too long, are a problem. */
function sheetsOf(sheets: unknown): string[] {
  if (sheets === undefined) return []
  if (
    !Array.isArray(sheets) ||
    !sheets.every(
      (sheet) => typeof sheet === 'string' && sheet.length <= MAX_SHEET_TEXT,
    )
  )
    throw new Problem(400, AskProblem.HISTORY)
  return sheets as string[]
}

/**
 * A photo of the moto sheet Moto asked for (user, 2026-12-16): read with
 * Haiku, checked, read again with Sonnet when in doubt, then answered.
 */
async function sheetAnswer(
  request: Request,
  env: Env,
  now: Date,
  ask: Asker,
  read: SheetReader,
  weather: () => Promise<Weather | null>,
): Promise<SheetReply> {
  const { photo, sheet, history, sheets, careful } = await body(
    request,
    MAX_PHOTO + WITH_SHEETS,
  )
  if (typeof photo !== 'string' || photo === '' || photo.length > MAX_PHOTO)
    throw new Problem(400, SheetProblem.PHOTO)
  const name = typeof sheet === 'string' ? sheetName({ class: sheet }) : null
  const today = trackDate(now)
  const turns = await conversation(env, today, history)
  const last = turns.at(-1)
  if (
    !last ||
    !(await isMotosAnswer(env, today, sheetAsked({ name }, last.answer)))
  )
    throw new Problem(400, SheetProblem.NOT_ASKED)
  const carried = sheetsOf(sheets)
  if (carried.length >= MAX_SHEETS)
    throw new Problem(400, SheetProblem.TOO_MANY)
  await checkSheets(env, today, carried)
  const photoCode = await hexDigest(photo)
  const withCare = careful === true
  if (withCare && !(await isMotosAnswer(env, today, inDoubt(photoCode))))
    throw new Problem(400, SheetProblem.NOT_ASKED)
  // Each reading counts as a question, so photos can't run up the bill.
  const visitor = await countUse(QUESTIONS, request, env, today)
  let classes: SheetClass[]
  try {
    classes = await read(photo, withCare)
  } catch (error) {
    await noteError(env, "A moto sheet couldn't be read:", error)
    throw new Problem(502, SheetProblem.UNREAD)
  }
  // A class cut off at its top has no name: its rows can't be trusted.
  const whole = classes.filter((found) => found.class?.trim())
  if (whole.length === 0) throw new Problem(422, SheetProblem.UNREAD)
  const doubts = whole.map(sheetDoubts)
  if (!withCare && doubts.some((found) => found.length > 0)) {
    await rememberAnswer(env, today, inDoubt(photoCode))
    return { recheck: true }
  }
  const text = sheetText(whole, doubts, {
    cutOff: whole.length < classes.length,
    name,
    earlier: carried,
  })
  await rememberAnswer(env, today, sheetKept(text))
  const answer = await answered(request, env, now, ask, weather, {
    asked: sentSheet(name),
    turns,
    sheets: [...carried, text],
    sheetJustSent: true,
    visitor,
  })
  return { ...answer, sheet: text }
}

/** One wrong-looking row may be a rider near a state line; more is a misread. */
const MOST_DOUBTS = 1

/** A sheet as Moto is given it: the notes that come first, then the classes. */
function sheetText(
  classes: SheetClass[],
  doubts: string[][],
  {
    cutOff,
    name,
    earlier,
  }: { cutOff: boolean; name: string | null; earlier: string[] },
): string {
  const notes: string[] = []
  if (cutOff)
    notes.push(
      'Part of another class is in the photo, cut off at its top; it was left out.',
    )
  if (
    name !== null &&
    !classes.some(
      (found) => found.class?.trim().toLowerCase() === name.toLowerCase(),
    )
  )
    notes.push(`The ${name} class isn't in this photo.`)
  classes.forEach((found, i) => {
    if (doubts[i].length > MOST_DOUBTS)
      notes.push(
        `Unsure reading of ${found.class?.trim()}: ${doubts[i].join(' ')}`,
      )
    else if (doubts[i].length > 0)
      notes.push(`One row may be misread: ${doubts[i][0]}`)
  })
  // The race the conversation is on now: the latest sheet's.
  const before = earlier
    .map(raceOfSheet)
    .filter((race) => race !== null)
    .at(-1)
  const described = describeSheet(classes)
  const race = raceOfSheet(described)
  if (before && race && race !== before)
    notes.push(
      // A rider's own sheet starts a new explanation, so another race is
      // expected; a class's sheet asked for to go on with one is not (user,
      // 2026-12-16).
      name === null
        ? `This sheet starts on another race (${race}) than the sheets before (${before}): explain from this race's sheets, not the earlier ones.`
        : `This sheet is from another race (${race}) than the sheet before it (${before}), not the ${name} sheet asked for.`,
    )
  return [...notes.map((note) => `Note: ${note}`), described]
    .join('\n')
    .slice(0, MAX_SHEET_TEXT)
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
