import { ASK_PATH, AskProblem } from '../shared/ask'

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
