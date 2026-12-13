import { describe, expect, it } from 'vitest'
import { HEAR_MODEL, aiHearer } from './hear'

describe("Moto's ears", () => {
  it('turns speech into text, in English', async () => {
    const runs: { model: string; inputs: Record<string, unknown> }[] = []
    const hear = aiHearer({
      run: async (model, inputs) => {
        runs.push({ model, inputs })
        return { text: '  When is the next race?  ', word_count: 5 }
      },
    })
    expect(await hear('UklGRgAAAAA=')).toBe('When is the next race?')
    expect(runs).toEqual([
      {
        model: HEAR_MODEL,
        inputs: { audio: 'UklGRgAAAAA=', language: 'en', vad_filter: true },
      },
    ])
  })

  it('fails when no text comes back', async () => {
    const hear = aiHearer({ run: async () => ({ error: 'nope' }) })
    await expect(hear('UklGRgAAAAA=')).rejects.toThrow()
  })
})
