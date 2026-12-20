import { useId, useState } from 'react'
import {
  REPLY_MAX,
  REVIEW_TURNS,
  ReviewRole,
  type ReviewTurn,
  changeItems,
  changesIn,
  splitAnswer,
} from '../../../shared/forecastReview'
import { api, messageOf } from '../../api'
import { AdminSection } from './AdminSection'
import { AdminSectionId } from './sectionKey'
import { ForecastChanges } from './ForecastChanges'
import { ReviewWords } from './reviewWords'

const WHO: Record<ReviewRole, string> = {
  [ReviewRole.REVIEWER]: ReviewWords.CLAUDE,
  [ReviewRole.OPERATOR]: ReviewWords.YOU,
}

/** What a turn shows: Claude's answer without its list, which shows below. */
const shown = (turn: ReviewTurn) =>
  turn.role === ReviewRole.REVIEWER ? splitAnswer(turn.text).answer : turn.text

/**
 * Claude's suggestions for the forecast's rules, and a conversation about
 * them (user, 2026-12-14), with the running list of changes it would make,
 * which each answer updates and the operator deploys when it looks right to
 * them. Nothing changes from here: deployed, the list goes to GitHub, where
 * Claude Code makes it and the operator approves it.
 */
export function ForecastReview() {
  const replyId = useId()
  const changesId = useId()
  const [turns, setTurns] = useState<ReviewTurn[]>([])
  const [reply, setReply] = useState('')
  /** What's being waited on, said in the status line; null when nothing. */
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  /** The changes last sent to GitHub, and where: shown as sent while the
   * list is still the same, so the same list can't be sent twice. */
  const [sent, setSent] = useState<{ url: string; changes: string } | null>(
    null,
  )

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
    })

  const canReply = turns.length > 0 && turns.length < REVIEW_TURNS
  const changes = changesIn(turns)
  const sentTo = sent !== null && sent.changes === changes ? sent.url : null

  /** Sends the changes listed, as the operator sees them. */
  const deploy = (listed: string) =>
    run(ReviewWords.SENDING, async () => {
      const { url } = await api.requestForecastChange(turns)
      setSent({ url, changes: listed })
    })
  return (
    // The tab's main action: open from the start.
    <AdminSection
      id={AdminSectionId.IMPROVE_FORECAST}
      title={ReviewWords.REVIEW_TITLE}
      defaultOpen
      className="review"
    >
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
                <p>{shown(turn)}</p>
              </li>
            ))}
          </ol>
          <div className="review__approve">
            <h3 id={changesId}>{ReviewWords.CHANGES_TITLE}</h3>
            {changes === null ? (
              <p>{ReviewWords.NO_CHANGES_YET}</p>
            ) : (
              <>
                <ul className="review__changes" aria-labelledby={changesId}>
                  {changeItems(changes).map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul>
                {sentTo ? (
                  <p>
                    {ReviewWords.SENT}{' '}
                    <a href={sentTo} target="_blank" rel="noreferrer">
                      {ReviewWords.SEE}
                    </a>
                  </p>
                ) : (
                  <>
                    <p>{ReviewWords.DEPLOY_HINT}</p>
                    <button
                      type="button"
                      className="button button--dark"
                      disabled={busy !== null}
                      onClick={() => void deploy(changes)}
                    >
                      {ReviewWords.DEPLOY}
                    </button>
                  </>
                )}
              </>
            )}
          </div>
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
      <ForecastChanges sent={sent?.url ?? null} />
    </AdminSection>
  )
}
