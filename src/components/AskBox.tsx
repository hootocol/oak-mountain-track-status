import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MAX_QUESTION, questionProblem } from '../../shared/ask'
import { askTrack, speakAnswer } from '../ask'
import { AskWords } from './askWords'
import { MicIcon, SpeakerIcon } from './icons'

const LANGUAGE = 'en-US'

/** The parts of the browser's speech recognition used here (not in every browser). */
interface Recognition {
  lang: string
  interimResults: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}
interface RecognitionEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }>>
}
type RecognitionClass = new () => Recognition

function recognitionClass(): RecognitionClass | null {
  const found = globalThis as {
    SpeechRecognition?: RecognitionClass
    webkitSpeechRecognition?: RecognitionClass
  }
  return found.SpeechRecognition ?? found.webkitSpeechRecognition ?? null
}

/** Errors that mean the browser won't listen, and what to do about each. */
const CANT_LISTEN: Record<string, string> = {
  'not-allowed': AskWords.MIC_BLOCKED,
  // On an iPhone: Siri and Dictation are off.
  'service-not-allowed': AskWords.DICTATION_OFF,
}

/** Errors that only mean nothing was said, or listening was stopped. */
const QUIET = new Set(['no-speech', 'aborted'])

/**
 * A tenth of a second of silence (8 kHz, 8-bit WAV), played in the tap itself:
 * a phone only lets audio play from a tap, and this lets the answer play after
 * the wait for Moto's voice.
 */
const SILENCE =
  'data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA=='

/** How long a voice gets to start before the page takes it as held back. */
const START_WAIT_MS = 3000

/** Whether playing starts in time: an iPhone can leave it waiting for ever. */
const startsInTime = (play: Promise<void>) =>
  Promise.race([
    play.then(
      () => true,
      () => false,
    ),
    new Promise<boolean>((resolve) =>
      setTimeout(() => resolve(false), START_WAIT_MS),
    ),
  ])

/** Where reading an answer aloud has got to. */
const Reading = {
  IDLE: 'idle',
  /** Waiting for Moto's voice. */
  LOADING: 'loading',
  /** Moto's voice is here, but the phone wants another tap to play it. */
  HELD: 'held',
} as const
type Reading = (typeof Reading)[keyof typeof Reading]

const READ_BUTTON: Record<Reading, string> = {
  [Reading.IDLE]: AskWords.READ,
  [Reading.LOADING]: AskWords.READ_LOADING,
  [Reading.HELD]: AskWords.PLAY,
}

const canSpeak = () =>
  'speechSynthesis' in globalThis && 'SpeechSynthesisUtterance' in globalThis

/** Riders' questions, typed or said, answered by Claude as Moto (D31). */
export function AskBox() {
  const [question, setQuestion] = useState('')
  // The box's words as they are this moment, for when listening ends.
  const latest = useRef('')
  const write = (words: string) => {
    latest.current = words
    setQuestion(words)
  }
  const [answer, setAnswer] = useState<{ asked: string; text: string } | null>(
    null,
  )
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const recognition = useRef<Recognition | null>(null)
  // The answer being read aloud in Moto's voice, if one is.
  const player = useRef<HTMLAudioElement | null>(null)
  const playing = useRef<string | null>(null)
  const speechWait = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Moto's voice couldn't be had, so taps read in the phone's own voice.
  const phoneOnly = useRef(false)
  const [reading, setReading] = useState<Reading>(Reading.IDLE)
  // Set at once, unlike `busy`, so a second ask in the same moment is turned away.
  const asking = useRef(false)
  const Listener = recognitionClass()

  // Closing mid-sentence stops listening without asking, and stops any talking.
  useEffect(
    () => () => {
      const listener = recognition.current
      if (listener) {
        listener.onend = listener.onresult = listener.onerror = null
        listener.abort()
      }
      stopReading()
    },
    [],
  )

  async function ask(text: string) {
    if (asking.current) return
    stopReading()
    const asked = text.trim()
    const wrong = questionProblem(asked)
    if (wrong) {
      setProblem(wrong)
      return
    }
    asking.current = true
    setBusy(true)
    setProblem(null)
    const reply = await askTrack(asked)
    asking.current = false
    setBusy(false)
    if ('answer' in reply) {
      setAnswer({ asked, text: reply.answer })
      // Anything typed since is the next question: it stays.
      write(latest.current.trim() === asked ? '' : latest.current)
    } else {
      setProblem(reply.error)
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    // Listening: stopping it asks what's in the box, said or typed.
    if (recognition.current) recognition.current.stop()
    else void ask(question)
  }

  function listen() {
    if (!Listener) return
    if (listening) {
      recognition.current?.stop()
      return
    }
    // So the mic doesn't hear Moto reading the last answer.
    stopReading()
    const heard = { failed: false }
    const listener = new Listener()
    listener.lang = LANGUAGE
    listener.interimResults = true
    listener.onresult = (event) => {
      write(Array.from(event.results, (r) => r[0].transcript).join(''))
    }
    listener.onerror = (event) => {
      if (QUIET.has(event.error)) return
      heard.failed = true
      setProblem(CANT_LISTEN[event.error] ?? AskWords.MIC_FAILED)
    }
    listener.onend = () => {
      recognition.current = null
      setListening(false)
      if (!heard.failed && latest.current.trim() !== '')
        void ask(latest.current)
    }
    recognition.current = listener
    setProblem(null)
    setListening(true)
    try {
      listener.start()
    } catch {
      recognition.current = null
      setListening(false)
      setProblem(AskWords.MIC_FAILED)
    }
  }

  function stopReading() {
    player.current?.pause()
    player.current = null
    if (playing.current) URL.revokeObjectURL(playing.current)
    playing.current = null
    if (speechWait.current) clearTimeout(speechWait.current)
    speechWait.current = null
    if (canSpeak()) speechSynthesis.cancel()
    setReading(Reading.IDLE)
  }

  /** In Moto's voice; in the phone's own when Moto's can't be had. */
  async function readAloud(text: string) {
    stopReading()
    setProblem(null)
    if (phoneOnly.current) {
      readOnPhone(text, { inTap: true })
      return
    }
    const audio = new Audio()
    player.current = audio
    audio.src = SILENCE
    audio.play().catch(() => {})
    setReading(Reading.LOADING)
    const voice = await speakAnswer(text)
    // Closed, or another answer tapped, while waiting.
    if (player.current !== audio) return
    if (!voice) {
      stopReading()
      phoneOnly.current = true
      readOnPhone(text, { inTap: false })
      return
    }
    playing.current = URL.createObjectURL(voice)
    audio.src = playing.current
    // Starting late, after all, counts too. (Not `paused`: that turns false
    // as soon as play is asked for, even while the phone holds it back.)
    let heard = false
    audio.onplaying = () => {
      heard = true
      if (player.current === audio) setReading(Reading.IDLE)
    }
    const started = await startsInTime(audio.play())
    if (player.current !== audio) return
    // Held back by the phone: one more tap plays it, as a phone always allows.
    setReading(started || heard ? Reading.IDLE : Reading.HELD)
  }

  /** Plays Moto's held-back answer, right in the tap. */
  async function playHeld() {
    const audio = player.current
    if (!audio) return
    const started = await startsInTime(audio.play())
    if (player.current !== audio) return
    if (started) {
      setReading(Reading.IDLE)
      return
    }
    stopReading()
    setProblem(AskWords.READ_FAILED)
  }

  /**
   * In the phone's own voice. An iPhone silently holds it back when it comes
   * after a wait, so then the next tap reads it in the tap itself, which it
   * allows; in a tap, holding back means it can't be read.
   */
  function readOnPhone(text: string, { inTap }: { inTap: boolean }) {
    if (!canSpeak()) {
      setProblem(AskWords.READ_FAILED)
      return
    }
    const speech = new SpeechSynthesisUtterance(text)
    speech.lang = LANGUAGE
    const heldBack = inTap ? AskWords.READ_FAILED : AskWords.READ_AGAIN
    const wait = setTimeout(() => setProblem(heldBack), START_WAIT_MS)
    speechWait.current = wait
    speech.onstart = () => {
      clearTimeout(wait)
      // Started late after all: no tap needed.
      setProblem((shown) => (shown === heldBack ? null : shown))
    }
    speechSynthesis.speak(speech)
  }

  return (
    <div className="ask">
      <form className="ask__form" onSubmit={submit}>
        <label className="sr-only" htmlFor="ask-question">
          {AskWords.LABEL}
        </label>
        <div className="ask__field">
          <input
            id="ask-question"
            type="text"
            enterKeyHint="send"
            autoComplete="off"
            maxLength={MAX_QUESTION}
            placeholder={AskWords.PLACEHOLDER}
            value={question}
            onChange={(event) => write(event.target.value)}
          />
          {Listener && (
            <button
              type="button"
              className={listening ? 'ask__mic ask__mic--on' : 'ask__mic'}
              aria-pressed={listening}
              aria-label={listening ? AskWords.MIC_STOP : AskWords.MIC}
              onClick={listen}
              disabled={busy}
            >
              <MicIcon />
            </button>
          )}
        </div>
        <button
          type="submit"
          className="button button--plate ask__send"
          disabled={busy}
        >
          {busy ? AskWords.THINKING : AskWords.ASK}
        </button>
      </form>
      {problem && (
        <p className="ask__problem" role="alert">
          {problem}
        </p>
      )}
      {/* The answer is read out by screen readers as it arrives. */}
      <div aria-live="polite">
        {answer && (
          <div className="ask__answer">
            <p className="ask__asked">{answer.asked}</p>
            <p className="ask__text">{answer.text}</p>
            <button
              type="button"
              className="button button--quiet ask__read"
              disabled={reading === Reading.LOADING}
              onClick={() =>
                reading === Reading.HELD
                  ? void playHeld()
                  : void readAloud(answer.text)
              }
            >
              <SpeakerIcon /> {READ_BUTTON[reading]}
            </button>
          </div>
        )}
      </div>
      <p className="ask__note">{AskWords.NOTE}</p>
    </div>
  )
}
