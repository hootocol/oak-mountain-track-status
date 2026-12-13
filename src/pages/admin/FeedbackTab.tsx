import { useEffect, useId, useState } from 'react'
import { FEEDBACK_KINDS, type FeedbackLog } from '../../../shared/feedback'
import { formatInstant } from '../../../shared/trackTime'
import { api } from '../../api'
import { FeedbackTabWords } from './feedbackTabWords'

const KIND_WORDS = new Map(
  FEEDBACK_KINDS.map(({ kind, words }) => [kind, words]),
)

/** What riders and families think of the site (user, 2026-12-13). */
export function FeedbackTab() {
  const [log, setLog] = useState<FeedbackLog | null>(null)
  const [failed, setFailed] = useState(false)
  const headingId = useId()

  useEffect(() => {
    let current = true
    api.feedback().then(
      (loaded) => current && setLog(loaded),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [])

  return (
    <section className="panel questions" aria-labelledby={headingId}>
      <h2 id={headingId}>{FeedbackTabWords.HEADING}</h2>
      {failed ? (
        <p className="admin-card__note">{FeedbackTabWords.FAILED}</p>
      ) : log === null ? (
        <p className="admin-card__note">{FeedbackTabWords.LOADING}</p>
      ) : log.notes.length === 0 ? (
        <p className="admin-card__note">{FeedbackTabWords.NONE}</p>
      ) : (
        <>
          <p className="admin-card__note">
            {FeedbackTabWords.COUNT(log.total)}
          </p>
          {log.total > log.notes.length && (
            <p className="admin-card__note">{FeedbackTabWords.NEWEST}</p>
          )}
          <div className="questions__list">
            {log.notes.map((note, i) => (
              <article key={i} className="ask__answer questions__asked">
                <p className="questions__when">
                  {[
                    formatInstant(note.sentAt),
                    ...(note.kind ? [KIND_WORDS.get(note.kind)] : []),
                    ...(note.page ? [FeedbackTabWords.FROM(note.page)] : []),
                  ].join(', ')}
                </p>
                <p className="feedback-note">{note.message}</p>
              </article>
            ))}
          </div>
        </>
      )}
      <p className="admin-card__note">{FeedbackTabWords.KEPT}</p>
    </section>
  )
}
