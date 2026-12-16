import { useEffect, useId, useState } from 'react'
import {
  LESSON_MAX,
  MOST_LESSONS,
  type MotoLesson,
} from '../../../shared/motoLessons'
import { api } from '../../api'
import { MotoBot } from '../../components/MotoBot'
import { TeachMotoWords } from './teachMotoWords'
import type { AdminTools } from './tools'

/**
 * What the operator teaches Moto (user, 2026-12-16: "How can I help Moto
 * permanently learn without code changes"): plain words Moto reads before
 * every answer, kept until removed.
 */
export function TeachMoto({
  tools: { busy, change },
}: {
  tools: Pick<AdminTools, 'busy' | 'change'>
}) {
  const fieldId = useId()
  const [lessons, setLessons] = useState<MotoLesson[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [draft, setDraft] = useState('')

  useEffect(() => {
    let live = true
    api.motoLessons().then(
      (loaded) => live && setLessons(loaded.lessons),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [])

  const full = lessons !== null && lessons.length >= MOST_LESSONS
  const closed = busy || lessons === null || full

  const teach = () =>
    void change(async () => {
      setLessons((await api.teachMoto(draft)).lessons)
      setDraft('')
      return { text: TeachMotoWords.TAUGHT }
    })
  const remove = (id: number) =>
    void change(async () => {
      setLessons((await api.forgetLesson(id)).lessons)
      return { text: TeachMotoWords.REMOVED }
    })

  return (
    <section
      className="admin-card day-note teach-moto"
      aria-labelledby={`${fieldId}-title`}
    >
      <h2 id={`${fieldId}-title`} className="admin-card__title day-note__title">
        <span className="moto-badge" aria-hidden="true">
          <MotoBot />
        </span>
        {TeachMotoWords.TITLE}
      </h2>
      <p className="admin-card__note">{TeachMotoWords.INTRO}</p>
      {failed ? (
        <p className="admin-card__note">{TeachMotoWords.FAILED}</p>
      ) : lessons === null ? (
        <p className="admin-card__note">{TeachMotoWords.LOADING}</p>
      ) : lessons.length === 0 ? (
        <p className="admin-card__note">{TeachMotoWords.NONE}</p>
      ) : (
        lessons && (
          <ul className="teach-moto__list">
            {lessons.map(({ id, lesson }) => (
              <li key={id}>
                <span>{lesson}</span>
                <button
                  type="button"
                  className="button button--quiet"
                  disabled={busy}
                  onClick={() => remove(id)}
                >
                  {TeachMotoWords.REMOVE}
                </button>
              </li>
            ))}
          </ul>
        )
      )}
      {full && <p className="admin-card__note">{TeachMotoWords.FULL}</p>}
      <label htmlFor={fieldId} className="day-note__label">
        {TeachMotoWords.LABEL}
      </label>
      <textarea
        id={fieldId}
        className="admin-textarea"
        rows={2}
        maxLength={LESSON_MAX}
        placeholder={TeachMotoWords.HINT}
        value={draft}
        readOnly={closed}
        onChange={(e) => setDraft(e.target.value)}
      />
      <button
        type="button"
        className="button button--quiet"
        disabled={closed || draft.trim() === ''}
        onClick={teach}
      >
        {TeachMotoWords.TEACH}
      </button>
    </section>
  )
}
