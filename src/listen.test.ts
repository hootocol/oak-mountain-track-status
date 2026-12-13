import { describe, expect, it } from 'vitest'
import { HEAR_RATE, MAX_HEAR, MAX_HEAR_SECONDS } from '../shared/ask'
import {
  NOTHING_SAID_MS,
  QUIET_AFTER_MS,
  SPEECH_LEVEL,
  SpeechEnd,
  base64,
  joined,
  level,
  toWav,
} from './listen'

const text = (bytes: Uint8Array, from: number, to: number) =>
  String.fromCharCode(...bytes.slice(from, to))
const view = (bytes: Uint8Array) => new DataView(bytes.buffer)

describe('a recording, as a WAV file', () => {
  it('is 16 kHz, 16-bit mono, whatever rate the mic records at', () => {
    const second = new Float32Array(48_000).fill(0.5)
    const wav = toWav(second, 48_000)
    expect(text(wav, 0, 4)).toBe('RIFF')
    expect(text(wav, 8, 16)).toBe('WAVEfmt ')
    expect(view(wav).getUint16(22, true)).toBe(1)
    expect(view(wav).getUint32(24, true)).toBe(HEAR_RATE)
    expect(view(wav).getUint16(34, true)).toBe(16)
    expect(text(wav, 36, 40)).toBe('data')
    expect(view(wav).getUint32(40, true)).toBe(HEAR_RATE * 2)
    expect(wav.length).toBe(44 + HEAR_RATE * 2)
    expect(view(wav).getUint32(4, true)).toBe(wav.length - 8)
  })

  it('averages the samples each new one stands for', () => {
    const wav = toWav(new Float32Array([0, 0.25, 0.5, 0.5, 0.75, 1]), 48_000)
    expect(view(wav).getInt16(44, true)).toBe(8191)
    expect(view(wav).getInt16(46, true)).toBe(24_575)
  })

  it('takes 44.1 kHz mics too', () => {
    const wav = toWav(new Float32Array(44_100), 44_100)
    expect(view(wav).getUint32(40, true)).toBe(HEAR_RATE * 2)
  })

  it('fits what the site takes, at the longest a rider can talk', () => {
    for (const rate of [44_100, 48_000]) {
      const longest = joined(
        Array.from({ length: 300 }, () => new Float32Array(4096)),
        rate,
      )
      expect(longest.length).toBe(MAX_HEAR_SECONDS * rate)
      expect(base64(toWav(longest, rate)).length).toBeLessThanOrEqual(MAX_HEAR)
    }
  })

  it('keeps the sound, clipped to what 16 bits hold', () => {
    const wav = toWav(new Float32Array([0.5, 0.5, 0.5, 2, 2, 2]), 48_000)
    expect(view(wav).getInt16(44, true)).toBe(16_383)
    expect(view(wav).getInt16(46, true)).toBe(32_767)
  })

  it('is sent as base64', () => {
    expect(base64(new TextEncoder().encode('RIFF'))).toBe('UklGRg==')
  })
})

describe('telling when a rider has finished talking', () => {
  const loud = SPEECH_LEVEL * 2
  const quiet = SPEECH_LEVEL / 2

  it('measures how loud a moment of sound is', () => {
    expect(level(new Float32Array([0.5, -0.5]))).toBeCloseTo(0.5)
    expect(level(new Float32Array(4))).toBe(0)
  })

  it('waits for speech, then for a pause after it', () => {
    const end = new SpeechEnd()
    expect(end.hear(quiet, 0)).toBe('waiting')
    expect(end.hear(loud, 500)).toBe('talking')
    expect(end.hear(quiet, 600)).toBe('talking')
    expect(end.hear(loud, 1000)).toBe('talking')
    expect(end.hear(quiet, 1100)).toBe('talking')
    expect(end.hear(quiet, 1100 + QUIET_AFTER_MS)).toBe('done')
  })

  it('gives up when nothing is said', () => {
    const end = new SpeechEnd()
    expect(end.hear(quiet, 0)).toBe('waiting')
    expect(end.hear(quiet, NOTHING_SAID_MS - 1)).toBe('waiting')
    expect(end.hear(quiet, NOTHING_SAID_MS)).toBe('nothing')
  })

  it('stops at the longest a rider can talk', () => {
    const end = new SpeechEnd()
    end.hear(loud, 0)
    const longest = MAX_HEAR_SECONDS * 1000
    expect(end.hear(loud, longest - 1)).toBe('talking')
    expect(end.hear(loud, longest)).toBe('done')
  })
})
