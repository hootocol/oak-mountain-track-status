import { useId, useState } from 'react'
import {
  REPLY_MAX,
  REVIEW_TURNS,
  ReviewRole,
  type ReviewTurn,
} from '../../../shared/forecastReview'
import { api, messageOf } from '../../api'
import { ReviewWords } from './reviewWords'

const WHO: Record<ReviewRole, string> = {
  [ReviewRole.REVIEWER]: ReviewWords.CLAUDE,
  [ReviewRole.OPERATOR]: ReviewWords.YOU,
}

/**
 * Claude's suggestions for the forecast's rules, and a conversation about
 * them (user, 2026-12-14). Nothing changes from here: the operator approves
 * a change and it's made in the rules' one home.
 */
export function ForecastReview() {
  const headingId = useId()
  const replyId = useId()
  const [turns, setTurns] = useState<ReviewTurn[]>([])
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  /** Sends the conversation, with the operator's reply when there is one. */
  const ask = async (asked: ReviewTurn[]) => {
    setBusy(true)
    setProblem('')
    try {
      const { text } = await api.reviewForecast(asked)
      setTurns([...asked, { role: ReviewRole.REVIEWER, text }])
      setReply('')
    } catch (error) {
      setProblem(messageOf(error))
    } finally {
      setBusy(false)
    }
  }

  const canReply = turns.length > 0 && turns.length < REVIEW_TURNS
  return (
    <section className="panel review" aria-labelledby={headingId}>
      <h2 id={headingId}>{ReviewWords.REVIEW_TITLE}</h2>
      <p>{ReviewWords.REVIEW_INTRO}</p>
      {turns.length === 0 ? (
        <button
          type="button"
          className="button button--dark"
          disabled={busy}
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
          <p className="review__approve">{ReviewWords.APPROVE}</p>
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
                readOnly={busy}
                onChange={(e) => setReply(e.target.value)}
              />
              <button
                type="submit"
                className="button button--dark"
                disabled={busy || reply.trim() === ''}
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
            disabled={busy}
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
        {busy ? ReviewWords.THINKING : problem}
      </p>
    </section>
  )
}
