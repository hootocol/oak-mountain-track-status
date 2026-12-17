import {
  answerParts,
  mentionsDriving,
  withoutDrivingReminder,
} from '../../shared/answerText'
import { AskWords } from './askWords'

/**
 * An answer's text, its lines of "- " items as a bulleted list, and a plain
 * warning under any drive time or distance (user, 2026-12-13), or any answer
 * to a question about driving: a list may say only "about 5.5 hours" (user,
 * 2026-12-17).
 */
export function AnswerText({
  text,
  question,
}: {
  text: string
  /** The question it answers. */
  question?: string
}) {
  return (
    <>
      {answerParts(withoutDrivingReminder(text)).map((part, i) =>
        Array.isArray(part) ? (
          <ul key={i} className="ask__list">
            {part.map((item, j) => (
              <li key={j}>{item}</li>
            ))}
          </ul>
        ) : (
          <p key={i} className="ask__text">
            {part}
          </p>
        ),
      )}
      {(mentionsDriving(text) ||
        (question !== undefined && mentionsDriving(question))) && (
        <p role="note" className="ask__rough">
          {AskWords.ROUGH_DRIVING}
        </p>
      )}
    </>
  )
}
