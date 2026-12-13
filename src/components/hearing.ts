import { MAX_QUESTION } from '../../shared/ask'
import { startRecording, type Recording } from '../listen'
import { AskWords } from './askWords'

/** What was said, as a question: cut at a word if it runs past the limit. */
export const asQuestion = (said: string) =>
  said.length <= MAX_QUESTION
    ? said
    : said.slice(0, MAX_QUESTION).replace(/\s+\S*$/, '')

/** Why the mic couldn't be had, for the rider. */
const micProblem = (error: unknown) =>
  error instanceof DOMException && error.name === 'NotAllowedError'
    ? AskWords.MIC_BLOCKED
    : AskWords.MIC_FAILED

/** The recording under way, if any, so it can be finished or cancelled. */
export interface Held {
  recording: Recording | null
  /** Done before the mic was on: finish as soon as it is. */
  doneEarly: boolean
}

/**
 * One go of the rider talking (D31): the recording (null when nothing was
 * said) or why the mic couldn't be had; nothing once `live` says it's not
 * wanted any more, as when the rider has cancelled.
 */
export async function recordOnce(
  sound: AudioContext,
  held: Held,
  live: () => boolean,
): Promise<{ said: string | null } | { problem: string } | undefined> {
  held.doneEarly = false
  try {
    const listening = await startRecording(sound)
    if (!live()) {
      listening.cancel()
      return
    }
    held.recording = listening
    if (held.doneEarly) listening.finish()
    const said = await listening.done
    held.recording = null
    return live() ? { said } : undefined
  } catch (error) {
    return live() ? { problem: micProblem(error) } : undefined
  }
}

/** Done talking: what was said so far is kept. */
export function finishRecording(held: Held) {
  if (held.recording) held.recording.finish()
  else held.doneEarly = true
}

/** Stops recording and throws away what was said. */
export function cancelRecording(held: Held) {
  held.recording?.cancel()
  held.recording = null
}
