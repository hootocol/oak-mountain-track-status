import { useEffect, useId, useState } from 'react'
import { NOTE_MAX, type DayNote as Note } from '../../../shared/forecastReview'
import { api } from '../../api'
import { MotoBot } from '../../components/MotoBot'
import { ReviewWords } from './reviewWords'
import type { AdminTools } from './tools'

/** The day's note as kept, and the words in the box. */
interface Box {
  day: Note | null
  draft: string
}

const isUnsaved = ({ day, draft }: Box) =>
  day !== null && draft.trim() !== (day.note ?? '')

/**
 * The operator's note on today (user, 2026-12-14): what the track's really
 * like, kept with the day for the forecast's suggestions to learn from. It
 * saves to the day it was loaded for, so words typed just before midnight
 * aren't lost or put on the next day, and it can't save over a note it
 * couldn't load.
 */
export function DayNote({
  tools: { today, busy, change },
}: {
  tools: Pick<AdminTools, 'today' | 'busy' | 'change'>
}) {
  const fieldId = useId()
  const [box, setBox] = useState<Box>({ day: null, draft: '' })
  const [failed, setFailed] = useState(false)
  // Asks again after a note saved to a day that's no longer today.
  const [reloads, setReloads] = useState(0)

  useEffect(() => {
    let live = true
    api
      .dayNote()
      .then((day) => {
        if (!live) return
        setFailed(false)
        // Words not yet saved stay, for the day they're about.
        setBox((now) => (isUnsaved(now) ? now : { day, draft: day.note ?? '' }))
      })
      .catch(() => {
        if (live) setFailed(true)
      })
    return () => {
      live = false
    }
  }, [today, reloads])

  const save = () =>
    void change(async () => {
      if (!box.day) throw new Error(ReviewWords.NOTE_FAILED)
      const day = await api.saveDayNote(box.day.date, box.draft)
      setBox({ day, draft: day.note ?? '' })
      if (day.date !== today) setReloads((n) => n + 1)
      return { text: day.note ? ReviewWords.SAVED : ReviewWords.CLEARED }
    })

  return (
    <section
      className="admin-card day-note"
      aria-labelledby={`${fieldId}-title`}
    >
      <h2 id={`${fieldId}-title`} className="admin-card__title day-note__title">
        <span className="moto-badge" aria-hidden="true">
          <MotoBot />
        </span>
        {ReviewWords.NOTE_TITLE}
      </h2>
      <label htmlFor={fieldId} className="day-note__label">
        {ReviewWords.NOTE_LABEL}
      </label>
      <textarea
        id={fieldId}
        className="admin-textarea"
        rows={3}
        maxLength={NOTE_MAX}
        placeholder={ReviewWords.NOTE_HINT}
        value={box.draft}
        readOnly={busy || box.day === null}
        onChange={(e) => {
          const draft = e.target.value
          setBox((now) => ({ ...now, draft }))
        }}
      />
      {failed && box.day === null && (
        <p className="admin-card__note">{ReviewWords.NOTE_FAILED}</p>
      )}
      <button
        type="button"
        className="button button--quiet"
        disabled={busy || !isUnsaved(box)}
        onClick={save}
      >
        {ReviewWords.SAVE}
      </button>
    </section>
  )
}
