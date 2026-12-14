import { useId, useState } from 'react'
import {
  REPLY_MAX,
  REVIEW_TURNS,
  ReviewRole,
  type ReviewTurn,
} from '../../../shared/forecastReview'
import { api, messageOf } from '../../api'
import { ForecastChanges } from './ForecastChanges'
import { ReviewWords } from './reviewWords'

const WHO: Record<ReviewRole, string> = {
  [ReviewRole.REVIEWER]: ReviewWords.CLAUDE,
  [ReviewRole.OPERATOR]: ReviewWords.YOU,
}

/**
 * Claude's suggestions for the forecast's rules, and a conversation about
 * them (user, 2026-12-14). Nothing changes from here: a change agreed goes
 * to GitHub, where Claude Code makes it and the operator approves it.
 */
export function ForecastReview() {
  const headingId = useId()
  const replyId = useId()
  const [turns, setTurns] = useState<ReviewTurn[]>([])
  const [reply, setReply] = useState('')
  /** What's being waited on, said in the status line; null when nothing. */
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  /** The change sent to GitHub, for the conversation as it ends now. */
  const [sentTo, setSentTo] = useState<string | null>(null)

  /** Waits on `work`, saying `waiting`, and says why if it fails. */
  const run = async (waiting: string, work: () => Promise<void>) => {
    setBusy(waiting)
    setProblem('')
    try {
      await work()
    } catch (error) {
      setProblem(messageOf(error))
    } finally {
      setBusy(null)
    }
  }

  /** Sends the conversation, with the operator's reply when there is one. */
  const ask = (asked: ReviewTurn[]) =>
    run(ReviewWords.THINKING, async () => {
      const { text } = await api.reviewForecast(asked)
      setTurns([...asked, { role: ReviewRole.REVIEWER, text }])
      setReply('')
      setSentTo(null)
    })

  /** Sends the change agreed, the one Claude's last answer describes. */
  const makeChange = () =>
    run(ReviewWords.SENDING, async () => {
      const { url } = await api.requestForecastChange(turns)
      setSentTo(url)
    })

  const canReply = turns.length > 0 && turns.length < REVIEW_TURNS
  return (
    <section className="panel review" aria-labelledby={headingId}>
      <h2 id={headingId}>{ReviewWords.REVIEW_TITLE}</h2>
      <p>{ReviewWords.REVIEW_INTRO}</p>
      {turns.length === 0 ? (
        <button
          type="button"
          className="button button--dark"
          disabled={busy !== null}
          onClick={() => void ask([])}
        >
          {ReviewWords.SUGGEST}
        </button>
      ) : (
        <>
          <ol className="review__turns">
            {turns.map((turn, index) => (
              <li
                key={index}
                className={`review__turn review__turn--${turn.role}`}
              >
                <span className="review__who">{WHO[turn.role]}</span>
                <p>{turn.text}</p>
              </li>
            ))}
          </ol>
          {sentTo ? (
            <p className="review__approve">
              {ReviewWords.SENT}{' '}
              <a href={sentTo} target="_blank" rel="noreferrer">
                {ReviewWords.SEE}
              </a>
            </p>
          ) : (
            <div className="review__approve">
              <p>{ReviewWords.APPROVE}</p>
              <button
                type="button"
                className="button button--dark"
                disabled={busy !== null}
                onClick={() => void makeChange()}
              >
                {ReviewWords.MAKE}
              </button>
            </div>
          )}
          {canReply ? (
            <form
              className="review__reply"
              onSubmit={(e) => {
                e.preventDefault()
                if (reply.trim() === '') return
                void ask([
                  ...turns,
                  { role: ReviewRole.OPERATOR, text: reply.trim() },
                ])
              }}
            >
              <label htmlFor={replyId}>{ReviewWords.REPLY}</label>
              <textarea
                id={replyId}
                className="admin-textarea"
                rows={3}
                maxLength={REPLY_MAX}
                value={reply}
                readOnly={busy !== null}
                onChange={(e) => setReply(e.target.value)}
              />
              <button
                type="submit"
                className="button button--dark"
                disabled={busy !== null || reply.trim() === ''}
              >
                {ReviewWords.SEND}
              </button>
            </form>
          ) : (
            <p>{ReviewWords.TOO_LONG}</p>
          )}
          <button
            type="button"
            className="button button--quiet"
            disabled={busy !== null}
            onClick={() => {
              setTurns([])
              setReply('')
              setProblem('')
            }}
          >
            {ReviewWords.START_AGAIN}
          </button>
        </>
      )}
      <p role="status" className="review__said">
        {busy ?? problem}
      </p>
      <ForecastChanges sent={sentTo} />
    </section>
  )
}
