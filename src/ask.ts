import { ContentType, Header, Method } from '../shared/http'
import {
  ASK_PATH,
  AskProblem,
  SPEAK_PATH,
  type AskAnswer,
  type RiderPointsLink,
  type Turn,
} from '../shared/ask'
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

/** How long to wait for Moto's voice before using the phone's own. */
export const SPEAK_TIMEOUT_MS = 15_000

/** An answer read aloud in Moto's voice (D31), or null when it can't be. */
export async function speakAnswer(text: string): Promise<Blob | null> {
  try {
    const response = await fetch(SPEAK_PATH, {
      method: Method.POST,
      headers: { [Header.CONTENT_TYPE]: ContentType.JSON },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(SPEAK_TIMEOUT_MS),
    })
    return response.ok ? await response.blob() : null
  } catch {
    return null
  }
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
): Promise<AskReply> {
  const reply = await post(ASK_PATH, { question, history }, 'answer')
  if (!('value' in reply)) return { error: reply.error ?? AskProblem.FAILED }
  const riderPoints = riderPointsOf(reply.all.riderPoints)
  return riderPoints
    ? { answer: reply.value, riderPoints }
    : { answer: reply.value }
}

/** Posts to the site and reads back one text field, or the site's reason why not. */
async function post(
  path: string,
  sent: unknown,
  field: string,
): Promise<
  { value: string; all: Record<string, unknown> } | { error: string | null }
> {
  try {
    const response = await fetch(path, {
      method: Method.POST,
      headers: { [Header.CONTENT_TYPE]: ContentType.JSON },
      body: JSON.stringify(sent),
    })
    const reply: unknown = await response.json()
    if (typeof reply === 'object' && reply !== null) {
      const all = reply as Record<string, unknown>
      const { [field]: value, error } = all
      if (response.ok && typeof value === 'string') return { value, all }
      if (typeof error === 'string') return { error }
    }
  } catch {
    // Falls through: the site couldn't be reached or read.
  }
  return { error: null }
}

/** A conversation with Moto as shown: each turn with its rider link, if any. */
export type ShownTurn = Turn & { riderPoints?: RiderPointsLink }

/** Where this visit's conversation with Moto is kept, in this tab only. */
const CONVERSATION_KEY = 'motoConversation'

/** The turns of a conversation kept, at most: the newest. */
export const KEPT_TURNS = 10

/**
 * This visit's conversation with Moto, so closing Moto or leaving the page
 * doesn't lose it (user, 2026-12-16): kept in the browser, never sent but
 * as the history of the next question.
 */
export function keptConversation(now = new Date()): ShownTurn[] {
  try {
    const kept = JSON.parse(
      sessionStorage.getItem(CONVERSATION_KEY) ?? '{}',
    ) as { day?: unknown; turns?: unknown }
    // Only today's: an answer about the track goes stale overnight.
    if (kept.day !== trackDate(now) || !Array.isArray(kept.turns)) return []
    return kept.turns.flatMap((turn: unknown) => {
      if (typeof turn !== 'object' || turn === null) return []
      const { question, answer, riderPoints } = turn as Record<string, unknown>
      if (typeof question !== 'string' || typeof answer !== 'string') return []
      const link = riderPointsOf(riderPoints)
      return [
        link ? { question, answer, riderPoints: link } : { question, answer },
      ]
    })
  } catch {
    return []
  }
}

export function keepConversation(turns: ShownTurn[], now = new Date()) {
  try {
    sessionStorage.setItem(
      CONVERSATION_KEY,
      JSON.stringify({ day: trackDate(now), turns: turns.slice(-KEPT_TURNS) }),
    )
  } catch {
    // Storage full or off: the conversation lasts while Moto is open.
  }
}
