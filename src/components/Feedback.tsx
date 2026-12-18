import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
} from 'react'
import {
  FEEDBACK_KINDS,
  MAX_FEEDBACK,
  feedbackProblem,
  type FeedbackKind,
} from '../../shared/feedback'
import { api, messageOf } from '../api'
import { askingToday, markAsked, markFirstSeen } from '../feedbackAsk'
import { FeedbackIcon } from './icons'
import { Sheet } from './Sheet'
import { FeedbackWords } from './feedbackWords'

/** The form, in a sheet: what kind (optional) and what they'd say. */
function FeedbackSheet({
  page,
  today,
  returnFocus,
  onSent,
  onClose,
}: {
  page: string
  /** The track's date, if the page has it; the browser's clock's, if not. */
  today?: string
  /** Where the focus goes on closing if what opened it is gone. */
  returnFocus?: RefObject<HTMLElement | null>
  onSent?: () => void
  onClose: () => void
}) {
  const [kind, setKind] = useState<FeedbackKind | null>(null)
  const [message, setMessage] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const fieldId = useId()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const problem = feedbackProblem(message, kind)
    if (problem) {
      setError(problem)
      return
    }
    setSending(true)
    setError(null)
    try {
      await api.sendFeedback(message.trim(), kind, page)
      // Sent from anywhere, it answers the site's ask.
      markAsked(today)
      setSent(true)
      onSent?.()
    } catch (failure) {
      setError(messageOf(failure))
    } finally {
      setSending(false)
    }
  }

  return (
    <Sheet
      heading={FeedbackWords.HEADING}
      returnFocus={returnFocus}
      onClose={onClose}
    >
      {sent ? (
        <div className="feedback">
          <p role="status">{FeedbackWords.THANKS}</p>
          <button type="button" className="button" onClick={onClose}>
            {FeedbackWords.DONE}
          </button>
        </div>
      ) : (
        <form className="feedback" onSubmit={submit} noValidate>
          <p className="muted">{FeedbackWords.INTRO}</p>
          <div
            className="feedback__kinds"
            role="group"
            aria-label={FeedbackWords.KIND}
          >
            {FEEDBACK_KINDS.map((choice) => (
              <button
                key={choice.kind}
                type="button"
                className="pill feedback__kind"
                aria-pressed={kind === choice.kind}
                onClick={() =>
                  setKind(kind === choice.kind ? null : choice.kind)
                }
              >
                {choice.words}
              </button>
            ))}
          </div>
          <label htmlFor={fieldId}>{FeedbackWords.LABEL}</label>
          <textarea
            id={fieldId}
            rows={5}
            maxLength={MAX_FEEDBACK}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
          <p className="feedback__private">{FeedbackWords.PRIVATE}</p>
          {error && (
            <p role="alert" className="feedback__error">
              {error}
            </p>
          )}
          <button type="submit" className="button" disabled={sending}>
            {sending ? FeedbackWords.SENDING : FeedbackWords.SEND}
          </button>
        </form>
      )}
    </Sheet>
  )
}

/**
 * A way to send feedback, on every page (user, 2026-12-13): a round icon
 * in the header, beside the bell, or a line of words in the footer (user,
 * 2026-12-18).
 */
export function FeedbackButton({
  page,
  inWords = false,
}: {
  page: string
  inWords?: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      {inWords ? (
        <button
          type="button"
          className="site-footer__feedback"
          onClick={() => setOpen(true)}
        >
          {FeedbackWords.FOOTER}
        </button>
      ) : (
        <button
          type="button"
          className="header-round"
          aria-label={FeedbackWords.BUTTON}
          title={FeedbackWords.BUTTON}
          onClick={() => setOpen(true)}
        >
          <FeedbackIcon />
        </button>
      )}
      {open && <FeedbackSheet page={page} onClose={() => setOpen(false)} />}
    </>
  )
}

/**
 * The site asking for feedback (user, 2026-12-13): a rider who first saw
 * the site a few days back is asked, then not for a while after they send
 * feedback or say not now. Its spot stays on the page when the ask goes, so
 * the focus has somewhere to land.
 */
export function FeedbackAsk({ today, page }: { today: string; page: string }) {
  const [asking, setAsking] = useState(() => askingToday(today))
  const [open, setOpen] = useState(false)
  const spot = useRef<HTMLDivElement>(null)
  const headingId = useId()

  useEffect(() => markFirstSeen(today), [today])

  return (
    <div ref={spot} tabIndex={-1} className="feedback-spot">
      {asking && (
        <section className="panel feedback-ask" aria-labelledby={headingId}>
          <h2 id={headingId}>{FeedbackWords.ASK_HEADING}</h2>
          <p>{FeedbackWords.ASK}</p>
          <div className="feedback-ask__actions">
            <button
              type="button"
              className="button"
              onClick={() => setOpen(true)}
            >
              {FeedbackWords.TELL_US}
            </button>
            <button
              type="button"
              className="button button--quiet"
              onClick={() => {
                markAsked(today)
                setAsking(false)
                spot.current?.focus()
              }}
            >
              {FeedbackWords.NOT_NOW}
            </button>
          </div>
        </section>
      )}
      {open && (
        <FeedbackSheet
          page={page}
          today={today}
          returnFocus={spot}
          onSent={() => setAsking(false)}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  )
}
