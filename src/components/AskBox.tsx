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
    if (canSpeak()) speechSynthesis.cancel()
  }

  /** In Moto's voice; in the phone's own when Moto's can't be had. */
  async function readAloud(text: string) {
    stopReading()
    const audio = new Audio()
    player.current = audio
    audio.src = SILENCE
    audio.play().catch(() => {})
    // The phone's own voice, woken in the tap too, in case it's needed.
    if (canSpeak()) speechSynthesis.speak(new SpeechSynthesisUtterance(''))
    const voice = await speakAnswer(text)
    // Closed, or another answer tapped, while waiting.
    if (player.current !== audio) return
    if (voice) {
      playing.current = URL.createObjectURL(voice)
      audio.src = playing.current
      try {
        await audio.play()
        return
      } catch {
        // Falls through to the phone's own voice.
      }
    }
    stopReading()
    if (!canSpeak()) {
      setProblem(AskWords.READ_FAILED)
      return
    }
    const speech = new SpeechSynthesisUtterance(text)
    speech.lang = LANGUAGE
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
              onClick={() => void readAloud(answer.text)}
            >
              <SpeakerIcon /> {AskWords.READ}
            </button>
          </div>
        )}
      </div>
      <p className="ask__note">{AskWords.NOTE}</p>
    </div>
  )
}
