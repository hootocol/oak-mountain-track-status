import { ASK_PATH, AskProblem, SPEAK_PATH } from '../shared/ask'

/** Set on a rider's phone once they've opened Moto or hidden its hello. */
export const MOTO_MET_KEY = 'moto-met'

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
}

/** An answer read aloud in Moto's voice (D31), or null when it can't be. */
/** How long to wait for Moto's voice before using the phone's own. */
export const SPEAK_TIMEOUT_MS = 15_000

export async function speakAnswer(text: string): Promise<Blob | null> {
  try {
    const response = await fetch(SPEAK_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(SPEAK_TIMEOUT_MS),
    })
    return response.ok ? await response.blob() : null
  } catch {
    return null
  }
}

export type AskReply = { answer: string } | { error: string }

/** A rider's question to the site (D31): its answer, or why there isn't one. */
export async function askTrack(question: string): Promise<AskReply> {
  try {
    const response = await fetch(ASK_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
    })
    const reply: unknown = await response.json()
    if (typeof reply === 'object' && reply !== null) {
      const { answer, error } = reply as Record<string, unknown>
      if (response.ok && typeof answer === 'string') return { answer }
      if (typeof error === 'string') return { error }
    }
  } catch {
    // Falls through: the site couldn't be reached or read.
  }
  return { error: AskProblem.FAILED }
}
