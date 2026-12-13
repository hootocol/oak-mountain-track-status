import { describe, expect, it } from 'vitest'
import { MOTO_VOICE, SPEAK_MODEL, aiSpeaker } from './speak'

describe("Moto's voice", () => {
  it("reads text in Moto's voice, as an MP3", async () => {
    const audio = new ReadableStream()
    const runs: { model: string; inputs: Record<string, unknown> }[] = []
    const speak = aiSpeaker({
      run: async (model, inputs) => {
        runs.push({ model, inputs })
        return audio
      },
    })
    expect(await speak('Saturday, June 5.')).toBe(audio)
    expect(runs).toEqual([
      {
        model: SPEAK_MODEL,
        inputs: {
          text: 'Saturday, June 5.',
          speaker: MOTO_VOICE,
          encoding: 'mp3',
        },
      },
    ])
  })

  it('reads a list as sentences, without its dashes', async () => {
    const said: unknown[] = []
    const speak = aiSpeaker({
      run: async (_, inputs) => {
        said.push(inputs.text)
        return new ReadableStream()
      },
    })
    await speak(
      'Within 7 hours:\n- Cajun Nationals\n- Music City?\nWatch the site.',
    )
    expect(said).toEqual([
      'Within 7 hours: Cajun Nationals. Music City? Watch the site.',
    ])
  })

  it('fails when no audio comes back', async () => {
    const speak = aiSpeaker({ run: async () => ({ error: 'nope' }) })
    await expect(speak('Hi.')).rejects.toThrow()
  })
})
