import { useEffect, useRef, useState } from 'react'
import { hearSpeech } from '../ask'
import { AskWords } from './askWords'
import {
  asQuestion,
  cancelRecording,
  finishRecording,
  recordOnce,
  type Held,
} from './hearing'

/** Where asking out loud has got to (D31). */
export const Aloud = {
  OFF: 'off',
  /** The mic is on. */
  LISTENING: 'listening',
  /** What was said is being turned into text. */
  HEARING: 'hearing',
} as const
export type Aloud = (typeof Aloud)[keyof typeof Aloud]

interface AloudOptions {
  /** The page's sound, made in the tap the first time it's wanted. */
  sound: () => AudioContext
  /** What was said, to ask as the question. */
  heard: (question: string) => void
  /** Shows why nothing was asked. */
  failed: (problem: string) => void
  /** Clears the way before the mic goes on. */
  starting: () => void
}

/**
 * The mic button (D31): one question, recorded on the page and turned into
 * text by the site, as Talk to Moto does. The phone's own speech recognition
 * isn't relied on, because an iPhone doesn't offer it to Home Screen apps.
 */
export function useAskAloud({ sound, heard, failed, starting }: AloudOptions) {
  const [aloud, setAloud] = useState<Aloud>(Aloud.OFF)
  // Which question is the live one: a cancelled one stops at its next step.
  const run = useRef(0)
  const held = useRef<Held>({ recording: null, doneEarly: false }).current

  // oxlint-disable-next-line react-hooks/exhaustive-deps -- on closing only
  useEffect(() => cancel, [])

  function cancel() {
    run.current++
    cancelRecording(held)
    setAloud(Aloud.OFF)
  }

  async function start() {
    starting()
    const mine = ++run.current
    const live = () => run.current === mine
    // In the tap itself, which is what lets a phone record.
    const context = sound()
    void context.resume()
    setAloud(Aloud.LISTENING)
    const recorded = await recordOnce(context, held, live)
    if (!recorded) return
    if ('problem' in recorded) {
      setAloud(Aloud.OFF)
      return failed(recorded.problem)
    }
    if (recorded.said === null) {
      setAloud(Aloud.OFF)
      return failed(AskWords.MIC_NOTHING)
    }
    setAloud(Aloud.HEARING)
    const text = await hearSpeech(recorded.said)
    if (!live()) return
    setAloud(Aloud.OFF)
    if ('error' in text) return failed(text.error)
    heard(asQuestion(text.text))
  }

  return { aloud, start, finish: () => finishRecording(held), cancel }
}
