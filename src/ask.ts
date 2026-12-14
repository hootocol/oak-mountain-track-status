import { ContentType, Header, Method } from '../shared/http'
import {
  ASK_PATH,
  AskProblem,
  HEAR_PATH,
  HearProblem,
  SPEAK_PATH,
  type Turn,
  VOICE_PATH,
  type VoiceStatus,
} from '../shared/ask'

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

export type AskReply = { answer: string } | { error: string }

/**
 * A rider's question to the site (D31), with the conversation so far: its
 * answer, or why there isn't one.
 */
export async function askTrack(
  question: string,
  history: Turn[] = [],
): Promise<AskReply> {
  const reply = await post(ASK_PATH, { question, history }, 'answer')
  return 'value' in reply
    ? { answer: reply.value }
    : { error: reply.error ?? AskProblem.FAILED }
}

export type HearReply = { text: string } | { error: string }

/** What a rider said to Moto (D31), as text, or why it couldn't be heard. */
export async function hearSpeech(audio: string): Promise<HearReply> {
  const reply = await post(HEAR_PATH, { audio }, 'text')
  return 'value' in reply
    ? { text: reply.value }
    : { error: reply.error ?? HearProblem.FAILED }
}

/** Whether asking out loud and talking work right now (D31); neither, if the site can't say. */
export async function voiceStatus(): Promise<VoiceStatus> {
  try {
    const response = await fetch(VOICE_PATH)
    const reply: unknown = await response.json()
    if (response.ok && typeof reply === 'object' && reply !== null) {
      const { hear, talk } = reply as Record<string, unknown>
      if (typeof hear === 'boolean' && typeof talk === 'boolean')
        return { hear, talk }
    }
  } catch {
    // Falls through: the site couldn't be reached or read.
  }
  return { hear: false, talk: false }
}

/** Posts to the site and reads back one text field, or the site's reason why not. */
async function post(
  path: string,
  sent: unknown,
  field: string,
): Promise<{ value: string } | { error: string | null }> {
  try {
    const response = await fetch(path, {
      method: Method.POST,
      headers: { [Header.CONTENT_TYPE]: ContentType.JSON },
      body: JSON.stringify(sent),
    })
    const reply: unknown = await response.json()
    if (typeof reply === 'object' && reply !== null) {
      const { [field]: value, error } = reply as Record<string, unknown>
      if (response.ok && typeof value === 'string') return { value }
      if (typeof error === 'string') return { error }
    }
  } catch {
    // Falls through: the site couldn't be reached or read.
  }
  return { error: null }
}
