import { useEffect, useId, useState } from 'react'
import { Review, formatPhone, type NewVolunteer } from '../../../shared/crew'
import { formatDayMonth, formatUpdated } from '../../../shared/trackTime'
import { api, messageOf } from '../../api'
import { useNow } from '../../useNow'
import { NewVolunteerWords as W } from './newVolunteerWords'
import { Home, Miles } from './StaffingParts'

/**
 * New volunteers, approved or denied after the fact (PLAN item 19): they
 * count on their races already, so nobody waits. Anyone who signs in to
 * the admin sees it, race leads too (user, 2026-12-30). It shows only when
 * there's something to say: someone waiting, what was just done, or a
 * problem (user, 2026-12-31: "Hide it"). `onChange` hears each approval or
 * denial; a new `edits` count, a change made to a volunteer elsewhere, loads
 * them again.
 */
export function NewVolunteers({
  onChange,
  edits = 0,
}: {
  onChange?: () => void
  edits?: number
}) {
  const id = useId()
  const now = useNow()
  const [list, setList] = useState<NewVolunteer[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** The volunteer whose approval or denial is being asked about. */
  const [asking, setAsking] = useState<{
    id: number
    review: Review
  } | null>(null)

  useEffect(() => {
    let live = true
    api.newVolunteers().then(
      (got) => {
        if (!live) return
        setList(got.volunteers)
        setError(null)
      },
      () => live && setError(W.LOAD_FAILED),
    )
    return () => {
      live = false
    }
  }, [edits])

  const act = async (volunteer: NewVolunteer, review: Review, move = false) => {
    setBusy(true)
    setError(null)
    setSaid(null)
    setAsking(null)
    try {
      if (review === Review.DENY) {
        setList((await api.denyVolunteer(volunteer.id)).volunteers)
        setSaid(W.denied(volunteer.name))
      } else {
        const { volunteers, moved } = await api.approveVolunteer(
          volunteer.id,
          move ? volunteer.takesOver.map((other) => other.id) : [],
        )
        setList(volunteers)
        setSaid(
          moved.length > 0
            ? W.approvedWith(volunteer.name, moved)
            : W.approved(volunteer.name),
        )
      }
      onChange?.()
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
    }
  }

  // Nobody waiting and nothing to say: nothing shows, not even while loading.
  if (!error && !said && !list?.length) return null

  return (
    <section
      className="admin-card new-volunteers"
      aria-labelledby={`${id}-title`}
    >
      <h2 id={`${id}-title`} className="admin-card__title">
        {W.TITLE}
      </h2>
      {!!list?.length && <p className="muted">{W.INTRO}</p>}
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
      {list !== null && list.length > 0 && (
        <ul className="new-volunteers__list">
          {list.map((volunteer) => (
            <li key={volunteer.id} aria-label={volunteer.name}>
              <div className="new-volunteers__head">
                <p className="new-volunteers__name">{volunteer.name}</p>
                <a href={`tel:+1${volunteer.phone}`}>
                  {formatPhone(volunteer.phone)}
                </a>
              </div>
              <Miles volunteer={volunteer} />
              <Home volunteer={volunteer} isNew />
              <p className="muted">
                {W.signedUp(
                  formatUpdated(volunteer.signedUp, now),
                  volunteer.signedUpIn,
                )}
              </p>
              <p>{W.races(volunteer.races.map(formatDayMonth))}</p>
              {volunteer.warnings.map((warning) => (
                <p key={warning} className="new-volunteers__warning">
                  {W.warning(warning, volunteer)}
                </p>
              ))}
              {asking?.id === volunteer.id ? (
                <div
                  className="new-volunteers__actions"
                  role="group"
                  aria-labelledby={`${id}-ask`}
                >
                  <p id={`${id}-ask`}>
                    {asking.review === Review.DENY
                      ? W.ASK_DENY
                      : W.askApprove(volunteer.takesOver)}
                  </p>
                  <button
                    type="button"
                    className={
                      asking.review === Review.DENY
                        ? 'button button--danger'
                        : 'button button--plate'
                    }
                    disabled={busy}
                    onClick={() =>
                      void act(
                        volunteer,
                        asking.review,
                        asking.review === Review.APPROVE,
                      )
                    }
                  >
                    {asking.review === Review.DENY
                      ? W.DENY_SURE
                      : W.APPROVE_SURE}
                  </button>
                  {asking.review === Review.APPROVE && (
                    <button
                      type="button"
                      className="button"
                      disabled={busy}
                      onClick={() => void act(volunteer, Review.APPROVE)}
                    >
                      {W.APPROVE_ONLY}
                    </button>
                  )}
                  <button
                    type="button"
                    className="button button--quiet"
                    onClick={() => setAsking(null)}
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
                      // Removing someone else's sign-up asks first.
                      volunteer.takesOver.length > 0
                        ? setAsking({
                            id: volunteer.id,
                            review: Review.APPROVE,
                          })
                        : void act(volunteer, Review.APPROVE)
                    }
                  >
                    {W.APPROVE}
                  </button>
                  <button
                    type="button"
                    className="button new-volunteers__deny"
                    disabled={busy}
                    onClick={() =>
                      setAsking({ id: volunteer.id, review: Review.DENY })
                    }
                  >
                    {W.DENY}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
