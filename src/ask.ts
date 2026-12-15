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
