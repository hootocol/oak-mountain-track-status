import { useEffect, useId, useState } from 'react'
import type { VisitCount, VisitCounts } from '../../../shared/visits'
import { api } from '../../api'

const ROWS: { key: Exclude<keyof VisitCounts, 'alerts'>; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'Last 7 days' },
  { key: 'month', label: 'Last 30 days' },
]

const number = new Intl.NumberFormat('en-US')

/** How many people the site reaches (D26). */
export function VisitorsCard() {
  const [counts, setCounts] = useState<VisitCounts | null>(null)
  const [failed, setFailed] = useState(false)
  const headingId = useId()

  useEffect(() => {
    let current = true
    api.visits().then(
      (loaded) => current && setCounts(loaded),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [])

  const cell = (count: VisitCount | undefined, field: keyof VisitCount) =>
    count ? number.format(count[field]) : '…'

  return (
    <section className="admin-card visitors" aria-labelledby={headingId}>
      <h2 id={headingId} className="admin-card__title">
        Visitors
      </h2>
      {failed ? (
        <p className="admin-card__note">Couldn't load the visitor counts.</p>
      ) : (
        <table className="visitors__table" aria-labelledby={headingId}>
          <thead>
            <tr>
              <td />
              <th scope="col">Visits</th>
              <th scope="col">Visitors</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(({ key, label }) => (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td>{cell(counts?.[key], 'visits')}</td>
                <td>{cell(counts?.[key], 'visitors')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!failed && (
        <p className="visitors__alerts">
          <span>Getting alerts</span>
          <strong>{counts ? number.format(counts.alerts) : '…'}</strong>
        </p>
      )}
      <p className="admin-card__note">
        A visit is one look at the site. Visitors are people, counted once a
        day, so someone who comes back on another day counts again. Your admin
        pages aren't counted. Getting alerts is the phones and computers with
        alerts turned on right now.
      </p>
    </section>
  )
}
