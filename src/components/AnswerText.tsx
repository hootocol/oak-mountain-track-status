import { answerParts } from '../../shared/answerText'

/** An answer's text, its lines of "- " items as a bulleted list (user, 2026-12-13). */
export function AnswerText({ text }: { text: string }) {
  return answerParts(text).map((part, i) =>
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
  )
}
