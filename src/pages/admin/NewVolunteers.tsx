import { useEffect, useId, useState } from 'react'
import { formatPhone, type NewVolunteer } from '../../../shared/crew'
import { formatDayMonth, formatUpdated } from '../../../shared/trackTime'
import { api, messageOf } from '../../api'
import { useNow } from '../../useNow'
import { NewVolunteerWords as W } from './newVolunteerWords'

/**
 * New volunteers, approved or denied after the fact (PLAN item 19): they
 * count on their races already, so nobody waits. Anyone who signs in to
 * the admin sees it, race leads too (user, 2026-12-30). `onChange` hears
 * each approval or denial.
 */
export function NewVolunteers({ onChange }: { onChange?: () => void }) {
  const id = useId()
  const now = useNow()
  const [list, setList] = useState<NewVolunteer[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [denying, setDenying] = useState<number | null>(null)

  useEffect(() => {
    let live = true
    api.newVolunteers().then(
      (got) => live && setList(got.volunteers),
      () => live && setError(W.LOAD_FAILED),
    )
    return () => {
      live = false
    }
  }, [])

  const act = async (
    volunteer: NewVolunteer,
    work: (id: number) => Promise<{ volunteers: NewVolunteer[] }>,
    words: (name: string) => string,
  ) => {
    setBusy(true)
    setError(null)
    setSaid(null)
    setDenying(null)
    try {
      setList((await work(volunteer.id)).volunteers)
      onChange?.()
      setSaid(words(volunteer.name))
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section
      className="admin-card new-volunteers"
      aria-labelledby={`${id}-title`}
    >
      <h2 id={`${id}-title`} className="admin-card__title">
        {W.TITLE}
      </h2>
      <p className="muted">{W.INTRO}</p>
      {said && (
        <p className="new-volunteers__said" role="status">
          {said}
        </p>
      )}
      {error && (
        <p className="new-volunteers__error" role="alert">
          {error}
        </p>
      )}
      {list === null ? (
        !error && <p className="muted">{W.LOADING}</p>
      ) : list.length === 0 ? (
        <p className="muted">{W.NONE}</p>
      ) : (
        <ul className="new-volunteers__list">
          {list.map((volunteer) => (
            <li key={volunteer.id} aria-label={volunteer.name}>
              <div className="new-volunteers__head">
                <p className="new-volunteers__name">{volunteer.name}</p>
                <a href={`tel:+1${volunteer.phone}`}>
                  {formatPhone(volunteer.phone)}
                </a>
              </div>
              <p className="muted">
                {W.signedUp(formatUpdated(volunteer.signedUp, now))}
                {volunteer.hidden && `. ${W.HIDDEN}`}
              </p>
              <p>{W.races(volunteer.races.map(formatDayMonth))}</p>
              {volunteer.warnings.map((warning) => (
                <p key={warning} className="new-volunteers__warning">
                  {W.warning(warning, volunteer.races.length)}
                </p>
              ))}
              {denying === volunteer.id ? (
                <div
                  className="new-volunteers__actions"
                  role="group"
                  aria-label={W.ASK_DENY}
                >
                  <p>{W.ASK_DENY}</p>
                  <button
                    type="button"
                    className="button button--danger"
                    disabled={busy}
                    onClick={() =>
                      void act(volunteer, api.denyVolunteer, W.denied)
                    }
                  >
                    {W.DENY_SURE}
                  </button>
                  <button
                    type="button"
                    className="button button--quiet"
                    onClick={() => setDenying(null)}
                  >
                    {W.KEEP}
                  </button>
                </div>
              ) : (
                <div className="new-volunteers__actions">
                  <button
                    type="button"
                    className="button button--plate"
                    disabled={busy}
                    onClick={() =>
                      void act(volunteer, api.approveVolunteer, W.approved)
                    }
                  >
                    {W.APPROVE}
                  </button>
                  <button
                    type="button"
                    className="button new-volunteers__deny"
                    disabled={busy}
                    onClick={() => setDenying(volunteer.id)}
                  >
                    {W.DENY}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="muted new-volunteers__note">{W.NOTE}</p>
    </section>
  )
}
