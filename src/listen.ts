import { HEAR_RATE, MAX_HEAR_SECONDS } from '../shared/ask'

/** How loud a moment must be to count as talking (root mean square, 0 to 1). */
export const SPEECH_LEVEL = 0.02
/** A pause this long after talking means the rider has finished. */
export const QUIET_AFTER_MS = 1200
/** Nobody talking this long after listening starts means nothing was said. */
export const NOTHING_SAID_MS = 7000
const LONGEST_MS = MAX_HEAR_SECONDS * 1000

/** How loud a moment of sound is. */
export function level(samples: Float32Array): number {
  let sum = 0
  for (const sample of samples) sum += sample * sample
  return samples.length === 0 ? 0 : Math.sqrt(sum / samples.length)
}

type Heard = 'waiting' | 'talking' | 'done' | 'nothing'

/** Tells, moment by moment, when a rider has finished talking. */
export class SpeechEnd {
  private started: number | null = null
  private lastLoud: number | null = null

  hear(loudness: number, at: number): Heard {
    this.started ??= at
    if (loudness >= SPEECH_LEVEL) this.lastLoud = at
    if (this.lastLoud === null) {
      return at - this.started >= NOTHING_SAID_MS ? 'nothing' : 'waiting'
    }
    if (at - this.started >= LONGEST_MS) return 'done'
    return at - this.lastLoud >= QUIET_AFTER_MS ? 'done' : 'talking'
  }
}

/**
 * A recording as a 16 kHz, 16-bit mono WAV file, which any transcriber takes,
 * whatever the phone's own recordings are like.
 */
export function toWav(samples: Float32Array, rate: number): Uint8Array {
  const step = rate / HEAR_RATE
  const count = Math.floor(samples.length / step)
  const bytes = new Uint8Array(44 + count * 2)
  const out = new DataView(bytes.buffer)
  const write = (at: number, text: string) =>
    [...text].forEach((char, i) => out.setUint8(at + i, char.charCodeAt(0)))
  write(0, 'RIFF')
  out.setUint32(4, bytes.length - 8, true)
  write(8, 'WAVEfmt ')
  out.setUint32(16, 16, true)
  out.setUint16(20, 1, true) // plain PCM
  out.setUint16(22, 1, true) // mono
  out.setUint32(24, HEAR_RATE, true)
  out.setUint32(28, HEAR_RATE * 2, true)
  out.setUint16(32, 2, true)
  out.setUint16(34, 16, true)
  write(36, 'data')
  out.setUint32(40, count * 2, true)
  for (let i = 0; i < count; i++) {
    // Each new sample is the average of the ones it stands for.
    const from = Math.floor(i * step)
    const to = Math.max(from + 1, Math.floor((i + 1) * step))
    let sum = 0
    for (let j = from; j < to; j++) sum += samples[j]
    const sample = Math.max(-1, Math.min(1, sum / (to - from)))
    out.setInt16(
      44 + i * 2,
      sample < 0 ? sample * 0x8000 : sample * 0x7fff,
      true,
    )
  }
  return bytes
}

export function base64(bytes: Uint8Array): string {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(text)
}

/** Whether this phone can record for Talk to Moto. */
export const canRecord = () =>
  typeof navigator !== 'undefined' &&
  typeof navigator.mediaDevices?.getUserMedia === 'function' &&
  'AudioContext' in globalThis

/** Listening to a rider, until they finish, or are told they're done. */
export interface Recording {
  /** What they said, as a base64 WAV file; null when nothing was said. */
  done: Promise<string | null>
  /** They're done talking: send what's been said. */
  finish(): void
  /** Throw it away. */
  cancel(): void
}

/** The recording's pieces as one, cut at the longest a rider can talk. */
export function joined(chunks: Float32Array[], rate: number): Float32Array {
  const longest = MAX_HEAR_SECONDS * rate
  const total = Math.min(
    longest,
    chunks.reduce((n, chunk) => n + chunk.length, 0),
  )
  const samples = new Float32Array(total)
  let at = 0
  for (const chunk of chunks) {
    if (at >= total) break
    const part = chunk.subarray(0, total - at)
    samples.set(part, at)
    at += part.length
  }
  return samples
}

/**
 * Starts listening. The mic is let go of as soon as listening ends, so the
 * phone plays Moto's answer on its speaker, not its earpiece. Throws when the
 * mic isn't allowed, or the sound can't be had.
 */
export async function startRecording(
  context: AudioContext,
): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true },
  })
  const letGo = () => stream.getTracks().forEach((track) => track.stop())
  try {
    await context.resume()
    if (context.state !== 'running') throw new Error('Sound is paused.')
    return listenTo(context, stream, letGo)
  } catch (error) {
    letGo()
    throw error
  }
}

function listenTo(
  context: AudioContext,
  stream: MediaStream,
  letGo: () => void,
): Recording {
  const rate = context.sampleRate
  const source = context.createMediaStreamSource(stream)
  // Old, but the one way to get the sound itself that every phone has.
  const processor = context.createScriptProcessor(4096, 1, 1)
  const silent = context.createGain()
  silent.gain.value = 0
  source.connect(processor)
  processor.connect(silent)
  silent.connect(context.destination)
  const chunks: Float32Array[] = []
  let received = 0
  const end = new SpeechEnd()
  let settle: (said: string | null) => void = () => {}
  const done = new Promise<string | null>((resolve) => (settle = resolve))
  let over = false
  const stop = (keep: boolean) => {
    if (over) return
    over = true
    clearTimeout(backstop)
    processor.onaudioprocess = null
    source.disconnect()
    processor.disconnect()
    silent.disconnect()
    letGo()
    settle(
      keep && chunks.length > 0
        ? base64(toWav(joined(chunks, rate), rate))
        : null,
    )
  }
  // The sound can stop coming (the phone locked, or paused it): the mic is let
  // go of anyway, by the clock, a little after the longest a rider can talk.
  const backstop = setTimeout(() => stop(true), (MAX_HEAR_SECONDS + 2) * 1000)
  processor.onaudioprocess = (event) => {
    const chunk = new Float32Array(event.inputBuffer.getChannelData(0))
    chunks.push(chunk)
    received += chunk.length
    // Timed by the sound itself, which arrives in bunches when the phone is busy.
    const heard = end.hear(level(chunk), (received / rate) * 1000)
    if (heard === 'done') stop(true)
    if (heard === 'nothing') stop(false)
  }
  return { done, finish: () => stop(true), cancel: () => stop(false) }
}
