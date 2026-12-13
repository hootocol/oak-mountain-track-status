import { useEffect, useRef, useState } from 'react'
import { hearSpeech, speakAnswer } from '../ask'
import { AskWords } from './askWords'
import {
  asQuestion,
  cancelRecording,
  finishRecording,
  recordOnce,
  type Held,
} from './hearing'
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
  /** The page's sound, made in the tap the first time it's wanted. */
  sound: () => AudioContext
  /** Asks a question as the box does: Moto's answer, or null with the reason shown. */
  ask: (question: string) => Promise<string | null>
  /** Shows why the conversation stopped. */
  stopped: (problem: string) => void
  /** Clears the way before talking starts. */
  starting: () => void
}

/**
 * Talk to Moto (D31): listen, answer out loud, listen again, until the rider
 * ends it. Each turn's recording is sent to be turned into text and then
 * dropped; the text is asked as the question, like a typed one.
 */
export function useTalk({ sound, ask, stopped, starting }: TalkOptions) {
  const [talk, setTalk] = useState<Talk>(Talk.OFF)
  // Which conversation is the live one: an ended one stops at its next step.
  const run = useRef(0)
  const player = useRef<HTMLAudioElement | null>(null)
  const held = useRef<Held>({ recording: null, doneEarly: false }).current
  const cutOff = useRef<(() => void) | null>(null)

  // oxlint-disable-next-line react-hooks/exhaustive-deps -- on closing only
  useEffect(() => end, [])

  function end() {
    run.current++
    cancelRecording(held)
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
    const context = sound()
    void context.resume()
    while (live()) {
      setTalk(Talk.LISTENING)
      const recorded = await recordOnce(context, held, live)
      if (!recorded) return
      if ('problem' in recorded) return stop(recorded.problem)
      if (recorded.said === null) return stop(AskWords.TALK_NOTHING)
      setTalk(Talk.THINKING)
      const heard = await hearSpeech(recorded.said)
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
    if (talk === Talk.LISTENING) finishRecording(held)
    if (talk === Talk.SPEAKING) {
      player.current?.pause()
      cutOff.current?.()
    }
  }

  return { talk, start, next, end }
}
