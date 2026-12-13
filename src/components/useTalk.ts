import { useEffect, useRef, useState } from 'react'
import { MAX_QUESTION } from '../../shared/ask'
import { hearSpeech, speakAnswer } from '../ask'
import { startRecording, type Recording } from '../listen'
import { AskWords } from './askWords'
import { SILENCE, startsInTime } from './playing'

/** Where a conversation with Moto has got to (D31). */
export const Talk = {
  OFF: 'off',
  LISTENING: 'listening',
  THINKING: 'thinking',
  SPEAKING: 'speaking',
} as const
export type Talk = (typeof Talk)[keyof typeof Talk]

interface TalkOptions {
  /** Asks a question as the box does: Moto's answer, or null with the reason shown. */
  ask: (question: string) => Promise<string | null>
  /** Shows why the conversation stopped. */
  stopped: (problem: string) => void
  /** Clears the way before talking starts. */
  starting: () => void
}

/** What was said, as a question: cut at a word if it runs past the limit. */
const asQuestion = (said: string) =>
  said.length <= MAX_QUESTION
    ? said
    : said.slice(0, MAX_QUESTION).replace(/\s+\S*$/, '')

/**
 * Talk to Moto (D31): listen, answer out loud, listen again, until the rider
 * ends it. Each turn's recording is sent to be turned into text and then
 * dropped; the text is asked as the question, like a typed one.
 */
export function useTalk({ ask, stopped, starting }: TalkOptions) {
  const [talk, setTalk] = useState<Talk>(Talk.OFF)
  // Which conversation is the live one: an ended one stops at its next step.
  const run = useRef(0)
  const context = useRef<AudioContext | null>(null)
  const player = useRef<HTMLAudioElement | null>(null)
  const recording = useRef<Recording | null>(null)
  const cutOff = useRef<(() => void) | null>(null)
  // "Done talking" before the mic was on: finish as soon as it is.
  const doneEarly = useRef(false)

  useEffect(
    () => () => {
      end()
      void context.current?.close()
    },
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- on closing only
    [],
  )

  function end() {
    run.current++
    recording.current?.cancel()
    recording.current = null
    player.current?.pause()
    cutOff.current?.()
    cutOff.current = null
    setTalk(Talk.OFF)
  }

  function stop(problem: string) {
    end()
    stopped(problem)
  }

  async function start() {
    starting()
    const mine = ++run.current
    const live = () => run.current === mine
    // In the tap itself, which is what lets a phone play Moto later on.
    const audio = new Audio()
    audio.src = SILENCE
    audio.play().catch(() => {})
    player.current = audio
    const sound = (context.current ??= new AudioContext())
    void sound.resume()
    while (live()) {
      setTalk(Talk.LISTENING)
      doneEarly.current = false
      let said: string | null
      try {
        const listening = await startRecording(sound)
        if (!live()) {
          listening.cancel()
          return
        }
        recording.current = listening
        if (doneEarly.current) listening.finish()
        said = await listening.done
        recording.current = null
      } catch (error) {
        const blocked =
          error instanceof DOMException && error.name === 'NotAllowedError'
        if (live()) stop(blocked ? AskWords.MIC_BLOCKED : AskWords.MIC_FAILED)
        return
      }
      if (!live()) return
      if (said === null) return stop(AskWords.TALK_NOTHING)
      setTalk(Talk.THINKING)
      const heard = await hearSpeech(said)
      if (!live()) return
      if ('error' in heard) return stop(heard.error)
      const answer = await ask(asQuestion(heard.text))
      if (!live()) return
      // The box has already said why there's no answer.
      if (answer === null) return end()
      const voice = await speakAnswer(answer)
      if (!live()) return
      if (!voice) return stop(AskWords.TALK_NO_VOICE)
      setTalk(Talk.SPEAKING)
      const played = await playThrough(audio, voice)
      if (!live()) return
      if (!played) return stop(AskWords.TALK_HELD)
    }
  }

  /**
   * Plays Moto's answer until it ends, stops (an error, or the phone pausing
   * it) or is cut off; false only when the phone held it back unasked.
   */
  async function playThrough(audio: HTMLAudioElement, voice: Blob) {
    const url = URL.createObjectURL(voice)
    try {
      const finished = new Promise<void>((resolve) => {
        audio.onended = audio.onerror = audio.onpause = () => resolve()
        cutOff.current = () => resolve()
      })
      audio.src = url
      const started = await Promise.race([
        startsInTime(audio.play()),
        // Cut off, or stopped, before it got going: no need to wait.
        finished.then(() => true),
      ])
      if (!started) return false
      await finished
      return true
    } finally {
      audio.onended = audio.onerror = audio.onpause = null
      cutOff.current = null
      URL.revokeObjectURL(url)
    }
  }

  /** The rider's next move: done talking, or talking over Moto. */
  function next() {
    if (talk === Talk.LISTENING) {
      if (recording.current) recording.current.finish()
      else doneEarly.current = true
    }
    if (talk === Talk.SPEAKING) {
      player.current?.pause()
      cutOff.current?.()
    }
  }

  return { talk, start, next, end }
}
