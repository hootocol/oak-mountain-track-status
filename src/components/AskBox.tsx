import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import {
  AskProblem,
  MAX_HISTORY,
  MAX_QUESTION,
  questionProblem,
} from '../../shared/ask'
import { MAX_SHEETS, SheetStage, sentSheet } from '../../shared/motoSheets'
import { shrinkPhoto } from '../sheetPhoto'
import { SheetReading } from './SheetReading'
import {
  askSheet,
  askTrack,
  keepConversation,
  keptConversation,
  speakAnswer,
  type ShownTurn,
} from '../ask'
import { spokenText } from '../../shared/answerText'
import { AnswerText } from './AnswerText'
import { Link } from '../router'
import {
  AskWords,
  MOTO_TOPICS,
  addSheet,
  noClass,
  seeRider,
  someExamples,
} from './askWords'
import { CloseIcon, PhotoIcon, SpeakerIcon, StopIcon } from './icons'
import { SILENCE, START_WAIT_MS, startsInTime } from './playing'

const LANGUAGE = 'en-US'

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

const READ_BUTTON: Record<Reading, string> = {
  [Reading.IDLE]: AskWords.READ,
  [Reading.LOADING]: AskWords.READ_LOADING,
  [Reading.HELD]: AskWords.PLAY,
  [Reading.SPEAKING]: AskWords.STOP_READING,
}

const canSpeak = () =>
  'speechSynthesis' in globalThis && 'SpeechSynthesisUtterance' in globalThis

/** A turn as shown: with the rider Moto looked up, if it did (D44). */
type Shown = ShownTurn

/** The button to the rider Moto looked up, on Rider points (D44). */
function RiderButton({ turn, onLeave }: { turn: Shown; onLeave?: () => void }) {
  const link = turn.riderPoints
  if (!link) return null
  return (
    <p className="ask__points">
      <Link to={link.path} className="button" onFollow={onLeave}>
        {link.rider ? seeRider(link.rider) : AskWords.SEE_RIDERS}
      </Link>
    </p>
  )
}

/**
 * The photo button for the moto sheet Moto asked for, and a way to say that
 * class didn't run (user, 2026-12-16). Only under an answer that asked.
 */
function SheetButtons({
  turn,
  onPhoto,
  onNoClass,
}: {
  turn: Shown
  onPhoto: (photo: File) => void
  onNoClass: (said: string) => void
}) {
  const wanted = turn.sheetWanted
  if (!wanted) return null
  return (
    <div className="ask__sheet">
      <label className="button button--plate ask__sheet-add">
        <PhotoIcon /> {addSheet(wanted.name)}
        <input
          type="file"
          accept="image/*"
          className="sr-only"
          onChange={(event) => {
            const photo = event.target.files?.[0]
            // So the same photo can be chosen again after a problem.
            event.target.value = ''
            if (photo) onPhoto(photo)
          }}
        />
      </label>
      {wanted.name && (
        <button
          type="button"
          className="button button--quiet"
          onClick={() => onNoClass(noClass(wanted.name!))}
        >
          {noClass(wanted.name)}
        </button>
      )}
      <p className="ask__sheet-tip">{AskWords.SHEET_TIP}</p>
    </div>
  )
}

/** Riders' questions, typed, answered by Claude as Moto (D31). */
export function AskBox({ onLeave }: { onLeave?: () => void } = {}) {
  const [question, setQuestion] = useState('')
  // The box's words as they are this moment, for when an answer comes.
  const latest = useRef('')
  const write = (words: string) => {
    latest.current = words
    setQuestion(words)
  }
  // The conversation so far; the ref has it at once, for the next question.
  const [turns, setTurns] = useState<Shown[]>(keptConversation)
  const conversation = useRef<Shown[]>(turns)
  const box = useRef<HTMLTextAreaElement>(null)
  /** The conversation, shown and kept for this visit (user, 2026-12-16). */
  const remember = (next: Shown[]) => {
    conversation.current = next
    setTurns(next)
    keepConversation(next)
  }
  const answer = turns.at(-1)
  // No more photos than a conversation may carry (review, 2026-12-16).
  const sheetsFull =
    turns.filter((turn) => turn.sheet !== undefined).length >= MAX_SHEETS
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // A moto sheet's photo being read, and how far (user, 2026-12-16).
  const [sheetRead, setSheetRead] = useState<{
    photo: string
    stage: SheetStage
  } | null>(null)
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

  // Closed while waiting on an answer: another Moto may be open by then.
  const closed = useRef(false)
  // Closing stops any reading aloud.
  // oxlint-disable-next-line react-hooks/exhaustive-deps -- on closing only
  useEffect(() => {
    closed.current = false
    return () => {
      closed.current = true
      stopReading()
    }
  }, [])

  /**
   * Adds an answer to the conversation: to the one kept, when Moto was closed
   * and maybe opened again while waiting, so nothing asked since is lost.
   */
  const addTurn = (turn: Shown) =>
    remember([
      ...(closed.current ? keptConversation() : conversation.current),
      turn,
    ])

  /** The last few turns, as the next question brings them. */
  const historyNow = () =>
    conversation.current
      .slice(-MAX_HISTORY)
      .map(({ question, answer }) => ({ question, answer }))

  /** The moto sheets sent in this conversation, as read, for Moto to go on from. */
  const sheetsSoFar = () =>
    conversation.current
      .flatMap((turn) => (turn.sheet ? [turn.sheet] : []))
      .slice(-MAX_SHEETS)

  /**
   * Sends a photo of the sheet Moto asked for (user, 2026-12-16), showing it
   * being read; read again with care when the first reading is in doubt.
   */
  async function sendSheet(file: File) {
    const wanted = conversation.current.at(-1)?.sheetWanted
    if (asking.current || !wanted) return
    stopReading()
    asking.current = true
    setBusy(true)
    setProblem(null)
    const shown = URL.createObjectURL(file)
    setSheetRead({ photo: shown, stage: SheetStage.READING })
    const done = (why: string | null) => {
      URL.revokeObjectURL(shown)
      setSheetRead(null)
      asking.current = false
      setBusy(false)
      setProblem(why)
    }
    let photo: string
    try {
      photo = await shrinkPhoto(file)
    } catch {
      done(AskWords.SHEET_UNREAD)
      return
    }
    const sent = {
      photo,
      sheet: wanted.name,
      history: historyNow(),
      sheets: sheetsSoFar(),
    }
    let reply = await askSheet(sent)
    if ('recheck' in reply) {
      setSheetRead({ photo: shown, stage: SheetStage.CHECKING })
      reply = await askSheet({ ...sent, careful: true })
    }
    if (!('answer' in reply)) {
      const why = 'error' in reply ? reply.error : AskProblem.FAILED
      // Too old to go on: the photo needs the question that asked for it.
      if (why === AskProblem.HISTORY) remember([])
      done(why)
      return
    }
    done(null)
    addTurn({
      question: sentSheet(wanted.name),
      answer: reply.answer,
      riderPoints: reply.riderPoints,
      sheetWanted: reply.sheetWanted,
      sheet: reply.sheet,
    })
  }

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
    let reply = await askTrack(asked, historyNow(), sheetsSoFar())
    if ('error' in reply && reply.error === AskProblem.HISTORY) {
      // Too old to go on (past midnight, say): start the conversation afresh.
      remember([])
      reply = await askTrack(asked)
    }
    asking.current = false
    setBusy(false)
    if (!('answer' in reply)) {
      setProblem(reply.error)
      return null
    }
    addTurn({
      question: asked,
      answer: reply.answer,
      riderPoints: reply.riderPoints,
      sheetWanted: reply.sheetWanted,
    })
    // Anything typed since is the next question: it stays.
    write(latest.current.trim() === asked ? '' : latest.current)
    return reply.answer
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    void ask(question)
  }

  // Enter sends, as the one-line box did; the box wraps a long question.
  function sendOnEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Not while the keyboard is still making a word (Japanese, say).
    if (
      event.key !== 'Enter' ||
      event.shiftKey ||
      event.nativeEvent.isComposing ||
      // Safari's word-making Enter.
      event.nativeEvent.keyCode === 229
    )
      return
    event.preventDefault()
    void ask(question)
  }

  /** Words into the box, ready to change, the cursor at their end. */
  function edit(words: string) {
    write(words)
    const field = box.current
    if (!field) return
    field.focus()
    // After React puts the words in.
    requestAnimationFrame(() =>
      field.setSelectionRange(words.length, words.length),
    )
  }

  // The box grows with the question, so all of it shows to change; before
  // it's drawn, so it never shows at the old height.
  useLayoutEffect(() => {
    const field = box.current
    if (!field) return
    field.style.height = 'auto'
    // scrollHeight leaves out the border, which the height takes in.
    const border = field.offsetHeight - field.clientHeight
    field.style.height = `${field.scrollHeight + border}px`
  }, [question])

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
          <textarea
            ref={box}
            id="ask-question"
            rows={1}
            enterKeyHint="send"
            autoComplete="off"
            maxLength={MAX_QUESTION}
            placeholder={AskWords.PLACEHOLDER}
            value={question}
            onChange={(event) => write(event.target.value)}
            onKeyDown={sendOnEnter}
          />
          {question !== '' && (
            <button
              type="button"
              className="ask__clear"
              aria-label={AskWords.CLEAR_LABEL}
              onClick={() => edit('')}
            >
              <CloseIcon />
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
      {turns.length === 0 && !busy && (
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
      {turns.length === 0 && !busy && (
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
      {sheetRead && (
        <SheetReading photo={sheetRead.photo} stage={sheetRead.stage} />
      )}
      {/* The answer is read out by screen readers as it arrives. */}
      <div aria-live="polite">
        {answer && (
          <div className="ask__answer">
            <p className="ask__asked">{answer.question}</p>
            <button
              type="button"
              className="button button--quiet ask__change"
              onClick={() => edit(answer.question)}
            >
              {AskWords.CHANGE}
            </button>
            <AnswerText text={answer.answer} />
            <RiderButton turn={answer} onLeave={onLeave} />
            {!busy && !sheetsFull && (
              <SheetButtons
                turn={answer}
                onPhoto={(photo) => void sendSheet(photo)}
                onNoClass={(said) => void ask(said)}
              />
            )}
            <button
              type="button"
              className="button button--quiet ask__read"
              disabled={reading === Reading.LOADING}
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
            <RiderButton turn={turn} onLeave={onLeave} />
          </div>
        ))}
      <p className="ask__note">{AskWords.NOTE}</p>
    </div>
  )
}
