import {
  Fragment,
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
import { shrinkPhoto, thumbnailOf } from '../sheetPhoto'
import { SheetReading } from './SheetReading'
import {
  askSheet,
  askTrack,
  keepConversation,
  keptConversation,
  keptConversationId,
  newConversationId,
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
import { PencilIcon, PhotoIcon, SendIcon, SpeakerIcon, StopIcon } from './icons'
import { SILENCE, START_WAIT_MS, startsInTime } from './playing'
import { MotoBot } from './MotoBot'
import { reducedMotion } from '../reducedMotion'
import { atEnd, scrollerOf } from './scroller'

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

/**
 * Riders' questions, typed, answered by Claude as Moto (D31), shown as a
 * conversation like a text thread (user, 2026-12-17): oldest first, your
 * questions on the right, Moto's answers on the left, the box at the bottom.
 */
export function AskBox({
  onLeave,
  onConversation,
  fresh = false,
}: {
  onLeave?: () => void
  /** Whether a new conversation may start now: there's one, and no answer is on its way. */
  onConversation?: (started: boolean) => void
  /** Started afresh by New conversation: the box is ready to type in. */
  fresh?: boolean
} = {}) {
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
  // Its name: an answer that comes after Moto was closed joins only this one.
  const conversationId = useRef(keptConversationId() ?? newConversationId())
  const box = useRef<HTMLTextAreaElement>(null)
  /** The conversation, shown and kept for this visit (user, 2026-12-16). */
  const remember = (next: Shown[]) => {
    conversation.current = next
    setTurns(next)
    keepConversation(next, new Date(), conversationId.current)
  }
  // No more photos than a conversation may carry (review, 2026-12-16).
  const sheetsFull =
    turns.filter((turn) => turn.sheet !== undefined).length >= MAX_SHEETS
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // The question on its way, shown at once as a text is (user, 2026-12-17).
  const [pending, setPending] = useState<string | null>(null)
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
  // Which answer Read it to me was last tapped under.
  const [readTurn, setReadTurn] = useState<number | null>(null)
  // The end of the conversation, just above the box: in the pane it scrolls in.
  const end = useRef<HTMLDivElement>(null)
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

  const started = turns.length > 0 && !busy
  useEffect(() => {
    onConversation?.(started)
  }, [onConversation, started])

  // Started afresh: ready to type the next question in. (`fresh` is set when
  // the box opens: New conversation opens a new one.)
  useEffect(() => {
    // From the top, with the examples; the box is in view at the bottom.
    if (fresh) box.current?.focus({ preventScroll: true })
  }, [fresh])

  // Returns nothing: Chrome's scrollIntoView returns a promise, which an
  // effect mustn't hand back to React as its clean-up (2026-12-17).
  // Anything added, yours or Moto's: the pane scrolled to its end, so the
  // newest message sits just above the box, as in a text app (user,
  // 2026-12-17). The pane itself, not the page: scrolling an element into
  // view moves every box around it, and an iPhone may scroll the page behind.
  // On opening, there at once, without gliding through the rest.
  const opened = useRef(false)
  const said = turns.length > 0 || pending !== null || busy
  useLayoutEffect(() => {
    if (!said) return
    const pane = scrollerOf(end.current)
    void pane?.scrollTo?.({
      top: pane.scrollHeight,
      behavior: opened.current && !reducedMotion() ? 'smooth' : 'auto',
    })
    opened.current = true
  }, [said, turns.length, pending, busy, sheetRead, problem])
  // At the end it stays, as the pane shrinks for a phone's keyboard or grows
  // again; scrolled back up to read, it's left there.
  useEffect(() => {
    const pane = scrollerOf(end.current)
    if (!pane || typeof ResizeObserver === 'undefined') return
    let wasAtEnd = atEnd(pane)
    const noted = () => {
      wasAtEnd = atEnd(pane)
    }
    const watch = new ResizeObserver(() => {
      if (wasAtEnd) pane.scrollTop = pane.scrollHeight
    })
    pane.addEventListener('scroll', noted, { passive: true })
    watch.observe(pane)
    return () => {
      pane.removeEventListener('scroll', noted)
      watch.disconnect()
    }
  }, [])

  /**
   * Adds an answer to the conversation: to the one kept, when Moto was closed
   * and maybe opened again while waiting, so nothing asked since is lost.
   */
  const addTurn = (turn: Shown) => {
    if (!closed.current) return remember([...conversation.current, turn])
    // Not into one started anew since, with New conversation (review, 2026-12-17).
    if (keptConversationId() !== conversationId.current) return
    remember([...keptConversation(), turn])
  }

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
    // Shown in the conversation; the sheet goes without it if it can't be made.
    const thumb = await thumbnailOf(file).catch(() => null)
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
      ...(typeof thumb === 'string' && { thumb }),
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
    setPending(asked)
    // Empties the box of the question sent, not of a draft beside a tapped
    // button's (review, 2026-12-17).
    if (latest.current.trim() === asked) write('')
    let reply = await askTrack(asked, historyNow(), sheetsSoFar())
    if ('error' in reply && reply.error === AskProblem.HISTORY) {
      // Too old to go on (past midnight, say): start the conversation afresh.
      remember([])
      reply = await askTrack(asked)
    }
    asking.current = false
    setBusy(false)
    setPending(null)
    if (!('answer' in reply)) {
      setProblem(reply.error)
      // Back in the box to try again, unless the next one is being typed.
      if (latest.current.trim() === '') write(asked)
      return null
    }
    addTurn({
      question: asked,
      answer: reply.answer,
      riderPoints: reply.riderPoints,
      sheetWanted: reply.sheetWanted,
    })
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

  /**
   * Read it to me, under each answer: the one being read says how far. A
   * function, not a component made anew each render, which would replace the
   * button at every keystroke, losing its focus (review, 2026-12-17).
   */
  function readButton(turn: Shown, at: number) {
    const mine = readTurn === at
    const now = mine ? reading : Reading.IDLE
    return (
      <button
        type="button"
        className="button button--quiet ask__read"
        disabled={now === Reading.LOADING}
        onClick={() => {
          if (now === Reading.SPEAKING) return stopReading()
          if (now === Reading.HELD) return void playHeld()
          setReadTurn(at)
          void readAloud(turn.answer)
        }}
      >
        {now === Reading.SPEAKING ? <StopIcon /> : <SpeakerIcon />}{' '}
        {READ_BUTTON[now]}
      </button>
    )
  }

  const empty = turns.length === 0 && pending === null && !busy

  return (
    <div className="ask">
      <p className="ask__note">{AskWords.NOTE}</p>
      {empty && (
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
      {empty && (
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
      {/* New messages are read out by screen readers as they arrive. */}
      <ol
        className="ask__thread"
        aria-label={AskWords.THREAD}
        aria-live="polite"
      >
        {turns.map((turn, i) => {
          const last = i === turns.length - 1
          return (
            <Fragment key={i}>
              <li className="ask__msg ask__msg--you">
                <span className="sr-only">{AskWords.YOU_SAID}</span>
                {turn.thumb && (
                  <img
                    className="ask__photo"
                    src={turn.thumb}
                    alt={AskWords.SHEET_PHOTO}
                  />
                )}
                <div className="ask__mine">
                  {/* A pencil beside it, as for changing anything (user,
                      2026-12-17). */}
                  {last && !turn.sheet && !busy && (
                    <button
                      type="button"
                      className="ask__change"
                      aria-label={AskWords.CHANGE}
                      onClick={() => edit(turn.question)}
                    >
                      <PencilIcon />
                    </button>
                  )}
                  <p className="ask__bubble">{turn.question}</p>
                </div>
              </li>
              <li className="ask__msg ask__msg--moto">
                <span className="ask__face" aria-hidden="true">
                  <MotoBot />
                </span>
                <div className="ask__said">
                  <span className="sr-only">{AskWords.MOTO_SAID}</span>
                  <div className="ask__bubble">
                    <AnswerText text={turn.answer} question={turn.question} />
                  </div>
                  <RiderButton turn={turn} onLeave={onLeave} />
                  {last && !busy && !sheetsFull && (
                    <SheetButtons
                      turn={turn}
                      onPhoto={(photo) => void sendSheet(photo)}
                      onNoClass={(said) => void ask(said)}
                    />
                  )}
                  {readButton(turn, i)}
                </div>
              </li>
            </Fragment>
          )
        })}
        {pending !== null && (
          <li className="ask__msg ask__msg--you">
            <span className="sr-only">{AskWords.YOU_SAID}</span>
            <p className="ask__bubble">{pending}</p>
          </li>
        )}
        {sheetRead && (
          <li className="ask__msg ask__msg--you ask__msg--sheet">
            <SheetReading photo={sheetRead.photo} stage={sheetRead.stage} />
          </li>
        )}
        {busy && !sheetRead && (
          <li className="ask__msg ask__msg--moto">
            <span className="ask__face" aria-hidden="true">
              <MotoBot />
            </span>
            <p className="ask__bubble ask__thinking" role="status">
              <span className="ask__dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span className="ask__thinking-words">{AskWords.THINKING}</span>
            </p>
          </li>
        )}
      </ol>
      {problem && (
        <p className="ask__problem" role="alert">
          {problem}
        </p>
      )}
      <div ref={end} className="ask__end" />
      <form className="ask__form" onSubmit={submit}>
        {/* While Moto answers, a light sweeps across the box, to be seen at
            a glance (user, 2026-12-17). */}
        {busy && <div className="ask__scan" aria-hidden="true" />}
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
          {/* Only once there's something to send, and no X to empty the
              box, as in a text app (user, 2026-12-17). */}
          {question.trim() !== '' && (
            <button
              type="submit"
              className="ask__send"
              aria-label={AskWords.ASK}
              disabled={busy}
            >
              <SendIcon />
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
