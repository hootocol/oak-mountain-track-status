import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import {
  AskProblem,
  MAX_HISTORY,
  MAX_QUESTION,
  questionProblem,
  type Turn,
  type VoiceStatus,
} from '../../shared/ask'
import { askTrack, speakAnswer, voiceStatus } from '../ask'
import { inHomeScreenApp } from '../homeScreen'
import { canRecord } from '../listen'
import { spokenText } from '../../shared/answerText'
import { AnswerText } from './AnswerText'
import { AskWords, MOTO_TOPICS, someExamples } from './askWords'
import { CloseIcon, MicIcon, SpeakerIcon, StopIcon } from './icons'
import { SILENCE, START_WAIT_MS, startsInTime } from './playing'
import { Aloud, useAskAloud } from './useAskAloud'
import { Talk, useTalk } from './useTalk'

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

/** Where reading an answer aloud has got to. */
const Reading = {
  IDLE: 'idle',
  /** Waiting for Moto's voice. */
  LOADING: 'loading',
  /** Moto's voice is here, but the phone wants another tap to play it. */
  HELD: 'held',
  /** Reading it now: the button stops it (user, 2026-12-13). */
  SPEAKING: 'speaking',
} as const
type Reading = (typeof Reading)[keyof typeof Reading]

const TALK_STATUS: Record<Talk, string> = {
  [Talk.OFF]: '',
  [Talk.LISTENING]: AskWords.TALK_LISTENING,
  [Talk.THINKING]: AskWords.TALK_THINKING,
  [Talk.SPEAKING]: AskWords.TALK_SPEAKING,
}

const READ_BUTTON: Record<Reading, string> = {
  [Reading.IDLE]: AskWords.READ,
  [Reading.LOADING]: AskWords.READ_LOADING,
  [Reading.HELD]: AskWords.PLAY,
  [Reading.SPEAKING]: AskWords.STOP_READING,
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
  // The conversation so far; the ref has it at once, for talking's loop.
  const [turns, setTurns] = useState<Turn[]>([])
  const conversation = useRef<Turn[]>([])
  const answer = turns.at(-1)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [listening, setListening] = useState(false)
  const recognition = useRef<Recognition | null>(null)
  // The answer being read aloud in Moto's voice, if one is.
  const player = useRef<HTMLAudioElement | null>(null)
  const playing = useRef<string | null>(null)
  const speechWait = useRef<ReturnType<typeof setTimeout> | null>(null)
  /** The phone's own voice reading now, if it is. */
  const speaking = useRef<SpeechSynthesisUtterance | null>(null)
  // Moto's voice couldn't be had, so taps read in the phone's own voice.
  const phoneOnly = useRef(false)
  const [reading, setReading] = useState<Reading>(Reading.IDLE)
  // What to suggest asking, until something is asked.
  const [examples] = useState(someExamples)
  const tryId = useId()
  const topicsId = useId()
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

  /** Asks Moto, with the conversation so far: the answer, or null with why shown. */
  async function ask(text: string): Promise<string | null> {
    if (asking.current) return null
    stopReading()
    const asked = text.trim()
    const wrong = questionProblem(asked)
    if (wrong) {
      setProblem(wrong)
      return null
    }
    asking.current = true
    setBusy(true)
    setProblem(null)
    let reply = await askTrack(asked, conversation.current.slice(-MAX_HISTORY))
    if ('error' in reply && reply.error === AskProblem.HISTORY) {
      // Too old to go on (past midnight, say): start the conversation afresh.
      conversation.current = []
      setTurns([])
      reply = await askTrack(asked)
    }
    asking.current = false
    setBusy(false)
    if (!('answer' in reply)) {
      // Over a limit, say, which may mean talking no longer works either.
      stoppedBy(reply.error)
      return null
    }
    conversation.current = [
      ...conversation.current,
      { question: asked, answer: reply.answer },
    ]
    setTurns(conversation.current)
    // Anything typed since is the next question: it stays.
    write(latest.current.trim() === asked ? '' : latest.current)
    return reply.answer
  }

  // Talking records on the page. The mic uses the browser's own speech
  // recognition, which costs nothing, except in an iPhone Home Screen app,
  // which hears nothing with it: there it records as talking does (D31).
  const canTalk = canRecord()
  const records = canTalk && (inHomeScreenApp() || !Listener)
  // One sound for the page, shared by the mic and talking: phones allow few.
  const context = useRef<AudioContext | null>(null)
  const sound = () => (context.current ??= new AudioContext())
  useEffect(() => () => void context.current?.close(), [])
  // What the site says works out loud right now: only that is offered (D31).
  const [works, setWorks] = useState<VoiceStatus>({ hear: false, talk: false })
  // Only the latest check counts: an older answer arriving late is dropped.
  const checks = useRef(0)
  const checkVoice = () => {
    if (!canTalk) return
    const mine = ++checks.current
    void voiceStatus().then((now) => {
      if (checks.current === mine) setWorks(now)
    })
  }
  useEffect(() => {
    checkVoice()
    // Closed: no answer is wanted any more. A count, not a node, so reading
    // it as it is then is right.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    return () => void checks.current++
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- on opening only
  }, [])
  /** A problem out loud may mean it no longer works: asks the site again. */
  const stoppedBy = (why: string) => {
    setProblem(why)
    checkVoice()
  }
  const aloud = useAskAloud({
    sound,
    heard: (said) => {
      write(said)
      void ask(said)
    },
    failed: stoppedBy,
    starting: () => {
      stopReading()
      setProblem(null)
    },
  })
  const talking = useTalk({
    sound,
    ask,
    stopped: stoppedBy,
    starting: () => {
      stopReading()
      recognition.current?.abort()
      aloud.cancel()
      setProblem(null)
    },
  })
  // While talking, typed questions wait: one conversation at a time.
  const isTalking = talking.talk !== Talk.OFF
  const isListening = listening || aloud.aloud === Aloud.LISTENING
  const isHearing = aloud.aloud === Aloud.HEARING
  const micInUse = isTalking || isListening
  // Each stays on screen while in use, whatever is checked meanwhile.
  const showMic = records
    ? works.hear || aloud.aloud !== Aloud.OFF
    : Listener !== null
  const showTalk = works.talk || isTalking

  function submit(event: FormEvent) {
    event.preventDefault()
    // Listening: stopping it asks what's in the box, said or typed.
    if (aloud.aloud === Aloud.LISTENING) aloud.finish()
    else if (recognition.current) recognition.current.stop()
    else void ask(question)
  }

  function listen() {
    if (records) {
      if (aloud.aloud === Aloud.LISTENING) aloud.finish()
      else void aloud.start()
      return
    }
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
    speaking.current = null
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
      // Moto's voice failing may mean talking no longer works either.
      checkVoice()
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
      if (player.current === audio) setReading(Reading.SPEAKING)
    }
    audio.onended = () => {
      if (player.current === audio) stopReading()
    }
    const started = await startsInTime(audio.play())
    if (player.current !== audio) return
    // Held back by the phone: one more tap plays it, as a phone always allows.
    setReading(started || heard ? Reading.SPEAKING : Reading.HELD)
  }

  /** Plays Moto's held-back answer, right in the tap. */
  async function playHeld() {
    const audio = player.current
    if (!audio) return
    const started = await startsInTime(audio.play())
    if (player.current !== audio) return
    if (started) {
      setReading(Reading.SPEAKING)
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
    const speech = new SpeechSynthesisUtterance(spokenText(text))
    speech.lang = LANGUAGE
    const heldBack = inTap ? AskWords.READ_FAILED : AskWords.READ_AGAIN
    const wait = setTimeout(() => setProblem(heldBack), START_WAIT_MS)
    speechWait.current = wait
    speech.onstart = () => {
      clearTimeout(wait)
      // Started late after all: no tap needed.
      setProblem((shown) => (shown === heldBack ? null : shown))
      if (speaking.current === speech) setReading(Reading.SPEAKING)
    }
    // Finished, or stopped: but not when a newer reading has taken its place.
    speech.onend = () => {
      if (speaking.current !== speech) return
      speaking.current = null
      setReading(Reading.IDLE)
    }
    speaking.current = speech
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
            disabled={isTalking || aloud.aloud !== Aloud.OFF}
          />
          {showMic && (
            <button
              type="button"
              className={isListening ? 'ask__mic ask__mic--on' : 'ask__mic'}
              aria-pressed={isListening}
              aria-label={isListening ? AskWords.MIC_STOP : AskWords.MIC}
              onClick={listen}
              disabled={busy || isTalking || isHearing}
            >
              <MicIcon />
            </button>
          )}
        </div>
        <button
          type="submit"
          className="button button--plate ask__send"
          disabled={busy || isTalking || isHearing}
        >
          {busy || isHearing ? AskWords.THINKING : AskWords.ASK}
        </button>
      </form>
      {problem && (
        <p className="ask__problem" role="alert">
          {problem}
        </p>
      )}
      {(showTalk || (records && showMic)) && (
        <div className="ask__talk">
          {showTalk && !isTalking && (
            <button
              type="button"
              className="button button--quiet ask__talk-start"
              disabled={busy || isHearing}
              onClick={() => void talking.start()}
            >
              <MicIcon /> {AskWords.TALK}
            </button>
          )}
          {isTalking && (
            <div className="ask__talking">
              <p className="ask__talk-status" aria-live="polite">
                {TALK_STATUS[talking.talk]}
              </p>
              {talking.talk !== Talk.THINKING && (
                <button
                  type="button"
                  className="button button--plate"
                  onClick={talking.next}
                >
                  {talking.talk === Talk.LISTENING
                    ? AskWords.TALK_DONE
                    : AskWords.TALK_OVER}
                </button>
              )}
              <button
                type="button"
                className="ask__talk-end"
                aria-label={AskWords.TALK_END}
                onClick={talking.end}
              >
                <CloseIcon />
              </button>
            </div>
          )}
          <p className="ask__talk-note">
            {!records
              ? AskWords.TALK_NOTE
              : showTalk
                ? AskWords.VOICE_NOTE
                : AskWords.MIC_NOTE}
          </p>
        </div>
      )}
      {turns.length === 0 && !busy && !isTalking && (
        <div className="ask__topics">
          <p className="ask__try-label" id={topicsId}>
            {AskWords.TOPICS}
          </p>
          {/* Two copies end to end, so the strip scrolls round without a gap. */}
          <div className="ask__topics-window">
            <div className="ask__topics-strip">
              {[false, true].map((copy) => (
                <ul
                  key={String(copy)}
                  className="ask__topics-list"
                  aria-labelledby={copy ? undefined : topicsId}
                  aria-hidden={copy || undefined}
                >
                  {MOTO_TOPICS.map((topic) => (
                    <li key={topic}>{topic}</li>
                  ))}
                </ul>
              ))}
            </div>
          </div>
        </div>
      )}
      {turns.length === 0 && !busy && !isTalking && (
        <div className="ask__try">
          <p className="ask__try-label" id={tryId}>
            {AskWords.TRY}
          </p>
          <ul className="ask__examples" aria-labelledby={tryId}>
            {examples.map((example) => (
              <li key={example}>
                <button
                  type="button"
                  className="ask__example"
                  disabled={aloud.aloud !== Aloud.OFF || listening}
                  onClick={() => {
                    write(example)
                    void ask(example)
                  }}
                >
                  {example}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {/* The answer is read out by screen readers as it arrives. */}
      <div aria-live="polite">
        {answer && (
          <div className="ask__answer">
            <p className="ask__asked">{answer.question}</p>
            <AnswerText text={answer.answer} />
            <button
              type="button"
              className="button button--quiet ask__read"
              // Not over the mic, which would hear it.
              disabled={reading === Reading.LOADING || micInUse}
              onClick={() =>
                reading === Reading.SPEAKING
                  ? stopReading()
                  : reading === Reading.HELD
                    ? void playHeld()
                    : void readAloud(answer.answer)
              }
            >
              {reading === Reading.SPEAKING ? <StopIcon /> : <SpeakerIcon />}{' '}
              {READ_BUTTON[reading]}
            </button>
          </div>
        )}
      </div>
      {/* Earlier in the conversation, newest first, under the newest. */}
      {turns
        .slice(0, -1)
        .reverse()
        .map((turn, i) => (
          <div
            className="ask__answer ask__answer--earlier"
            key={turns.length - 2 - i}
          >
            <p className="ask__asked">{turn.question}</p>
            <AnswerText text={turn.answer} />
          </div>
        ))}
      <p className="ask__note">{AskWords.NOTE}</p>
    </div>
  )
}
