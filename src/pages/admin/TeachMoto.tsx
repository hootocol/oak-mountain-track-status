import { useEffect, useId, useState } from 'react'
import {
  LESSON_MAX,
  MOST_LESSONS,
  type MotoLesson,
} from '../../../shared/motoLessons'
import { formatInstant, formatTrackDate } from '../../../shared/trackTime'
import { api } from '../../api'
import { CloseIcon } from '../../components/icons'
import { MotoBot } from '../../components/MotoBot'
import { Fold } from './Fold'
import { TeachMotoWords } from './teachMotoWords'
import type { AdminTools } from './tools'

/** When a lesson was taught: to the minute, or its date for older ones. */
const taught = ({ addedAt, addedOn }: MotoLesson) =>
  addedAt ? formatInstant(addedAt) : formatTrackDate(addedOn)

/** Lessons with every word searched for, in any order, any case. */
function matching(lessons: MotoLesson[], search: string) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean)
  return lessons.filter(({ lesson }) => {
    const text = lesson.toLowerCase()
    return words.every((word) => text.includes(word))
  })
}

/**
 * What the operator teaches Moto (user, 2026-12-16: "How can I help Moto
 * permanently learn without code changes"): plain words Moto reads before
 * every answer, kept until removed. It folds to its header, each lesson to
 * a line (when, and its first words) with an X, and a search finds one
 * among many, so the page stays short.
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
  const [search, setSearch] = useState('')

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
  const shown = lessons === null ? [] : matching(lessons, search)

  const teach = () =>
    void change(async () => {
      setLessons((await api.teachMoto(draft)).lessons)
      setDraft('')
      // So the lesson just taught shows, whatever was searched for.
      setSearch('')
      return { text: TeachMotoWords.TAUGHT }
    })
  // No "are you sure": Undo teaches it again.
  const remove = ({ id, lesson }: MotoLesson) =>
    void change(async () => {
      setLessons((await api.forgetLesson(id)).lessons)
      return {
        text: TeachMotoWords.REMOVED,
        undo: () =>
          void change(async () => {
            setLessons((await api.teachMoto(lesson)).lessons)
            return { text: TeachMotoWords.BACK }
          }),
      }
    })

  return (
    <Fold
      className="admin-card day-note teach-moto"
      summary={
        <span className="admin-card__title day-note__title">
          <span className="moto-badge" aria-hidden="true">
            <MotoBot />
          </span>
          <h2 className="teach-moto__title">{TeachMotoWords.TITLE}</h2>
          {lessons !== null && (
            <span className="fold__count">
              {TeachMotoWords.count(lessons.length)}
            </span>
          )}
        </span>
      }
    >
      <p className="admin-card__note">{TeachMotoWords.INTRO}</p>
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
      {full && <p className="admin-card__note">{TeachMotoWords.FULL}</p>}
      {failed ? (
        <p className="admin-card__note">{TeachMotoWords.FAILED}</p>
      ) : lessons === null ? (
        <p className="admin-card__note">{TeachMotoWords.LOADING}</p>
      ) : lessons.length === 0 ? (
        <p className="admin-card__note">{TeachMotoWords.NONE}</p>
      ) : (
        <>
          <input
            type="search"
            className="admin-input teach-moto__search"
            aria-label={TeachMotoWords.SEARCH}
            placeholder={TeachMotoWords.SEARCH}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {shown.length === 0 ? (
            <p className="admin-card__note">{TeachMotoWords.NO_MATCH}</p>
          ) : (
            <ul className="teach-moto__list">
              {shown.map((lesson) => (
                <li key={lesson.id} className="teach-moto__lesson">
                  <details>
                    <summary>
                      <span className="teach-moto__when">{taught(lesson)}</span>
                      <span className="teach-moto__preview">
                        {lesson.lesson}
                      </span>
                    </summary>
                    <p className="teach-moto__words">{lesson.lesson}</p>
                  </details>
                  <button
                    type="button"
                    className="teach-moto__remove"
                    aria-label={TeachMotoWords.remove(lesson.lesson)}
                    disabled={busy}
                    onClick={() => remove(lesson)}
                  >
                    <CloseIcon />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Fold>
  )
}
