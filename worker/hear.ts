import type { AiRunner } from './speak'

/** Moto's ears (D31): OpenAI's Whisper on Cloudflare's Workers AI. */
export const HEAR_MODEL = '@cf/openai/whisper-large-v3-turbo'

/** Turns a WAV recording, base64, into what was said. */
export type Hearer = (audio: string) => Promise<string>

export function aiHearer(ai: AiRunner): Hearer {
  return async (audio) => {
    // vad_filter skips the quiet, so silence isn't heard as words.
    const result = await ai.run(HEAR_MODEL, {
      audio,
      language: 'en',
      vad_filter: true,
    })
    const text = (result as { text?: unknown } | null)?.text
    if (typeof text !== 'string') throw new Error('No text came back.')
    return text.trim()
  }
}
