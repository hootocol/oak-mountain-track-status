import { useEffect, useId, useState } from 'react'
import {
  QUESTION_KEEP_DAYS,
  QUESTIONS_SHOWN,
  type QuestionLog,
} from '../../../shared/questionLog'
import { addDays, formatInstant } from '../../../shared/trackTime'
import { api } from '../../api'
import { AnswerText } from '../../components/AnswerText'
import { MotoToday } from './MotoToday'
import { Totals } from './Totals'
import { TotalsWords } from './totalsWords'

const QuestionsWords = {
  HEADING: "Moto's questions",
  FAILED: "Couldn't load Moto's questions.",
  NONE: `No questions in the last ${QUESTION_KEEP_DAYS} days.`,
  NO_ANSWER: "Moto couldn't answer this one.",
  LOADING: 'Loading…',
  NEWEST: `Showing the newest ${QUESTIONS_SHOWN}.`,
  KEPT: `Kept ${QUESTION_KEEP_DAYS} days, with phone numbers and emails taken out. Who asked is only Person 1, 2 and so on, for that day only.`,
} as const

const number = new Intl.NumberFormat('en-US')

/** What riders asked Moto, and how many (user, 2026-12-13). */
export function QuestionsTab({ today }: { today: string }) {
  const [log, setLog] = useState<QuestionLog | null>(null)
  const [failed, setFailed] = useState(false)
  const headingId = useId()

  useEffect(() => {
    let current = true
    api.questions().then(
      (loaded) => current && setLog(loaded),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [])

  const askedSince = (from: string) =>
    (log?.days ?? [])
      .filter((day) => day.date >= from)
      .reduce((sum, day) => sum + day.asked, 0)
  const counts = [
    { label: TotalsWords.TODAY, asked: askedSince(today) },
    { label: TotalsWords.lastDays(7), asked: askedSince(addDays(today, -6)) },
    {
      label: TotalsWords.lastDays(QUESTION_KEEP_DAYS),
      asked: askedSince(addDays(today, 1 - QUESTION_KEEP_DAYS)),
    },
  ]

  return (
    <section className="panel questions" aria-labelledby={headingId}>
      <h2 id={headingId}>{QuestionsWords.HEADING}</h2>
      <MotoToday />
      {failed ? (
        <p className="admin-card__note">{QuestionsWords.FAILED}</p>
      ) : log === null ? (
        <p className="admin-card__note">{QuestionsWords.LOADING}</p>
      ) : (
        log && (
          <>
            <Totals
              totals={counts.map(({ label, asked }) => ({
                label,
                count: number.format(asked),
              }))}
            />
            {log.questions.length === QUESTIONS_SHOWN && (
              <p className="admin-card__note">{QuestionsWords.NEWEST}</p>
            )}
            {log.questions.length === 0 ? (
              <p className="admin-card__note">{QuestionsWords.NONE}</p>
            ) : (
              <div className="questions__list">
                {log.questions.map((asked, i) => (
                  <article key={i} className="ask__answer questions__asked">
                    <p className="questions__when">
                      {formatInstant(asked.askedAt)}
                    </p>
                    <h3 className="ask__asked">{asked.question}</h3>
                    {asked.answer === null ? (
                      <p className="admin-card__note">
                        {QuestionsWords.NO_ANSWER}
                      </p>
                    ) : (
                      <AnswerText
                        text={asked.answer}
                        question={asked.question}
                      />
                    )}
                  </article>
                ))}
              </div>
            )}
          </>
        )
      )}
      <p className="admin-card__note">{QuestionsWords.KEPT}</p>
    </section>
  )
}
