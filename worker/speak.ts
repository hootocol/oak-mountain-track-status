import { spokenText } from '../shared/answerText'

/** Moto's voice (D31): Deepgram's Aura-2 on Cloudflare's Workers AI. */
export const SPEAK_MODEL = '@cf/deepgram/aura-2-en'

/**
 * Arcas: American, "natural, smooth, clear, comfortable" in Deepgram's voice
 * list (user asked for a natural male voice, 2026-12-13).
 */
export const MOTO_VOICE = 'arcas'

/** Reads text aloud: MP3 audio, as it's made. */
export type Speaker = (text: string) => Promise<ReadableStream>

/** The part of the Workers AI binding used here, so tests can stand in for it. */
export interface AiRunner {
  run(model: string, inputs: Record<string, unknown>): Promise<unknown>
}

/**
 * Whether Workers AI said the free daily allowance is used up (error 4006),
 * which lasts until midnight UTC on the free plan.
 */
export const isAllowanceUsedUp = (error: unknown) =>
  error instanceof Error && error.message.includes('4006:')

export function aiSpeaker(ai: AiRunner): Speaker {
  return async (text) => {
    const audio = await ai.run(SPEAK_MODEL, {
      text: spokenText(text),
      speaker: MOTO_VOICE,
      encoding: 'mp3',
    })
    if (!(audio instanceof ReadableStream))
      throw new Error('No audio came back.')
    return audio
  }
}
