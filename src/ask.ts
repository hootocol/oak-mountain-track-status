import { visitorHeader } from './visitorId'
import { ContentType, Header, Method } from '../shared/http'
import {
  ASK_PATH,
  AskProblem,
  type AskAnswer,
  type RiderPointsLink,
  type Turn,
} from '../shared/ask'
import {
  MAX_MOTO_CHOICES,
  MAX_MOTO_WORDS,
  SHEET_PATH,
  motoOutlinesOf,
  turnOf,
  type MotoOutline,
  type SheetTurn,
  type SheetWanted,
} from '../shared/motoSheets'
import { SitePath } from '../shared/sitePages'
import { trackDate } from '../shared/trackTime'

/** Set on a rider's phone once they've opened Moto or hidden its hello. */
export const MOTO_MET_KEY = 'moto-met'
/** Sent on the window when a rider meets Moto, for what waits on that. */
export const MOTO_MET_EVENT = 'moto-met'

/** Whether this phone has met Moto. Without storage, it says hello each visit. */
export function hasMetMoto(): boolean {
  try {
    return localStorage.getItem(MOTO_MET_KEY) !== null
  } catch {
    return false
  }
}

export function meetMoto(): void {
  try {
    localStorage.setItem(MOTO_MET_KEY, '1')
  } catch {
    // No storage (a private window): the hello comes back next visit.
  }
  window.dispatchEvent(new Event(MOTO_MET_EVENT))
}

export type AskReply = AskAnswer | { error: string }

/** A rider link from Moto, kept only when it is to this site's Rider points. */
function riderPointsOf(value: unknown): RiderPointsLink | null {
  if (typeof value !== 'object' || value === null) return null
  const { path, rider } = value as Record<string, unknown>
  if (typeof path !== 'string' || !path.startsWith(`${SitePath.RIDERS}?`))
    return null
  if (rider !== null && typeof rider !== 'string') return null
  return { path, rider }
}

/**
 * A rider's question to the site (D31), with the conversation so far: its
 * answer, or why there isn't one.
 */
export async function askTrack(
  question: string,
  history: Turn[] = [],
  sheets: string[] = [],
): Promise<AskReply> {
  // Sheets only once there are some: most questions have none.
  const sent =
    sheets.length > 0 ? { question, history, sheets } : { question, history }
  const reply = await post(ASK_PATH, sent, 'answer')
  if (!('value' in reply)) return { error: reply.error ?? AskProblem.FAILED }
  return answerOf(reply.value, reply.all)
}

/** An answer with what came with it: the rider looked up, the sheet asked for. */
function answerOf(answer: string, all: Record<string, unknown>): AskAnswer {
  const riderPoints = riderPointsOf(all.riderPoints)
  const sheetWanted = sheetWantedOf(all.sheetWanted)
  return {
    answer,
    ...(riderPoints && { riderPoints }),
    ...(sheetWanted && { sheetWanted }),
    ...(all.racePointsWanted === true && { racePointsWanted: true }),
    ...(all.goldCupRaceWanted === true && { goldCupRaceWanted: true }),
    ...motoChoicesOf(all.motoChoices),
  }
}

/** The motos Moto offered to pick from: short words only, as a turn's field. */
function motoChoicesOf(value: unknown): { motoChoices?: string[] } {
  if (!Array.isArray(value)) return {}
  const motos = value
    .filter(
      (moto): moto is string =>
        typeof moto === 'string' &&
        moto !== '' &&
        moto.length <= MAX_MOTO_WORDS,
    )
    .slice(0, MAX_MOTO_CHOICES)
  return motos.length > 0 ? { motoChoices: motos } : {}
}

/** The outlines of the motos on a sheet's photo, checked, as a turn's field. */
function outlinesOf(value: unknown): { outlines?: MotoOutline[] } {
  const outlines = motoOutlinesOf(value)
  return outlines.length > 0 ? { outlines } : {}
}

/** The sheet Moto asked for, if it's one. */
function sheetWantedOf(value: unknown): SheetWanted | null {
  if (typeof value !== 'object' || value === null) return null
  const { name } = value as Record<string, unknown>
  return typeof name === 'string' || name === null ? { name } : null
}

/** A photo of a moto sheet Moto asked for (user, 2026-12-16), and the conversation so far. */
export interface SheetSent {
  photo: string
  sheet: string | null
  history: Turn[]
  sheets: string[]
  /** Read again with care, after a reading in doubt. */
  careful?: boolean
  /** Turned upright, after a reading found it sideways or upside down. */
  turned?: true
}

export type SheetAnswer =
  | (AskAnswer & { sheet: string; outlines?: MotoOutline[] })
  | { recheck: true }
  | { turn: SheetTurn }
  | { error: string }

/** Moto's answer to a sheet's photo, or that it's reading it again, or why not. */
export async function askSheet(sent: SheetSent): Promise<SheetAnswer> {
  const reply = await post(SHEET_PATH, sent, 'answer')
  if ('value' in reply) {
    const { sheet } = reply.all
    if (typeof sheet === 'string')
      return {
        ...answerOf(reply.value, reply.all),
        sheet,
        ...outlinesOf(reply.all.outlines),
      }
    return { error: AskProblem.FAILED }
  }
  if (reply.all?.recheck === true) return { recheck: true }
  const turn = turnOf(reply.all?.turn)
  if (turn !== 0) return { turn }
  return { error: reply.error ?? AskProblem.FAILED }
}

/** Posts to the site and reads back one text field, or the site's reason why not. */
async function post(
  path: string,
  sent: unknown,
  field: string,
): Promise<
  | { value: string; all: Record<string, unknown> }
  | { error: string | null; all?: Record<string, unknown> }
> {
  try {
    const response = await fetch(path, {
      method: Method.POST,
      headers: { [Header.CONTENT_TYPE]: ContentType.JSON, ...visitorHeader() },
      body: JSON.stringify(sent),
    })
    const reply: unknown = await response.json()
    if (typeof reply === 'object' && reply !== null) {
      const all = reply as Record<string, unknown>
      const { [field]: value, error } = all
      if (response.ok && typeof value === 'string') return { value, all }
      if (typeof error === 'string') return { error }
      // Not an answer, but word of what to do with it next.
      if (response.ok) return { error: null, all }
    }
  } catch {
    // Falls through: the site couldn't be reached or read.
  }
  return { error: null }
}

/** A conversation with Moto as shown: each turn with its rider link, if any. */
export type ShownTurn = Turn & {
  riderPoints?: RiderPointsLink
  /** The moto sheet Moto asked for a photo of (user, 2026-12-16). */
  sheetWanted?: SheetWanted
  /** Moto asked which points the race was, for buttons to tap (user, 2026-12-20). */
  racePointsWanted?: true
  /** Moto asked whether it was a Gold Cup race, for Yes and No to tap (user, 2026-12-29). */
  goldCupRaceWanted?: true
  /** The motos on the sheet, for the asker to tap theirs (user, 2026-12-20). */
  motoChoices?: string[]
  /** The moto sheet sent with this turn, as read: sent with later questions. */
  sheet?: string
  /** Each moto's outline on that sheet's photo, to tap (user, 2026-12-20). */
  outlines?: MotoOutline[]
  /** A small copy of that sheet's photo, shown in the conversation; never sent. */
  thumb?: string
}

/** Where this visit's conversation with Moto is kept, in this tab only. */
const CONVERSATION_KEY = 'motoConversation'

/** The turns of a conversation kept, at most: the newest. */
export const KEPT_TURNS = 20

/**
 * A conversation left this long starts afresh the next time Moto opens
 * (user, 2026-12-17): by then it's another question, not a follow-up.
 */
export const CONVERSATION_IDLE_MS = 2 * 60 * 60 * 1000

/** Only a small JPEG made here is shown as a sheet's photo. */
const THUMB_START = 'data:image/jpeg;base64,'

/**
 * This visit's conversation with Moto, so closing Moto or leaving the page
 * doesn't lose it (user, 2026-12-16): kept in the browser, never sent but
 * as the history of the next question.
 */
export function keptConversation(now = new Date()): ShownTurn[] {
  try {
    const kept = JSON.parse(
      sessionStorage.getItem(CONVERSATION_KEY) ?? '{}',
    ) as { day?: unknown; at?: unknown; turns?: unknown }
    // Only today's: an answer about the track goes stale overnight. And only
    // one still going: left 2 hours, it starts afresh.
    if (kept.day !== trackDate(now) || !Array.isArray(kept.turns)) return []
    if (
      typeof kept.at !== 'number' ||
      now.getTime() - kept.at > CONVERSATION_IDLE_MS
    )
      return []
    return kept.turns.flatMap((turn: unknown) => {
      if (typeof turn !== 'object' || turn === null) return []
      const {
        question,
        answer,
        riderPoints,
        sheetWanted,
        racePointsWanted,
        goldCupRaceWanted,
        motoChoices,
        sheet,
        outlines,
        thumb,
      } = turn as Record<string, unknown>
      if (typeof question !== 'string' || typeof answer !== 'string') return []
      const link = riderPointsOf(riderPoints)
      const wanted = sheetWantedOf(sheetWanted)
      return [
        {
          question,
          answer,
          ...(link && { riderPoints: link }),
          ...(wanted && { sheetWanted: wanted }),
          ...(racePointsWanted === true && { racePointsWanted: true as const }),
          ...(goldCupRaceWanted === true && {
            goldCupRaceWanted: true as const,
          }),
          ...motoChoicesOf(motoChoices),
          ...(typeof sheet === 'string' && { sheet }),
          ...outlinesOf(outlines),
          ...(typeof thumb === 'string' &&
            thumb.startsWith(THUMB_START) && { thumb }),
        },
      ]
    })
  } catch {
    return []
  }
}

/** A new conversation's name, so an answer meant for another isn't added to it. */
export const newConversationId = (): string =>
  globalThis.crypto?.randomUUID?.() ?? String(Math.random())

/** The name of the conversation kept, if there is one. */
export function keptConversationId(): string | null {
  try {
    const { id } = JSON.parse(
      sessionStorage.getItem(CONVERSATION_KEY) ?? '{}',
    ) as { id?: unknown }
    return typeof id === 'string' ? id : null
  } catch {
    return null
  }
}

/** Keeps the conversation; without its name, as a new one (New conversation). */
export function keepConversation(
  turns: ShownTurn[],
  now = new Date(),
  id = newConversationId(),
) {
  try {
    sessionStorage.setItem(
      CONVERSATION_KEY,
      JSON.stringify({
        id,
        day: trackDate(now),
        at: now.getTime(),
        turns: turns.slice(-KEPT_TURNS),
      }),
    )
  } catch {
    // Storage full or off: the conversation lasts while Moto is open.
  }
}
