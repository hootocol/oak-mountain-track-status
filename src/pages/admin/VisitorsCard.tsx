import { useEffect, useState } from 'react'
import {
  HERE_MS,
  type VisitCount,
  type VisitCounts,
} from '../../../shared/visits'
import { api } from '../../api'
import { whileShown } from '../../visit'
import { AboutThis, AdminSection } from './AdminSection'
import { AdminSectionId } from './sectionKey'
import { Totals } from './Totals'
import { TotalsWords } from './totalsWords'

/** The days counted (D26): today, the last 7 and the last 30. */
const number = new Intl.NumberFormat('en-US')

const VisitorsWords = {
  HEADING: 'Visitors',
  FAILED: "Couldn't load the visitor counts.",
  today: (people: number) =>
    `${number.format(people)} ${people === 1 ? 'person' : 'people'} today`,
} as const

const PERIODS: {
  key: Exclude<keyof VisitCounts, 'alerts' | 'now'>
  label: string
}[] = [
  { key: 'today', label: TotalsWords.TODAY },
  { key: 'week', label: TotalsWords.lastDays(7) },
  { key: 'month', label: TotalsWords.lastDays(30) },
]

/** Who's on the site, and on the admin pages, right now (user, 2026-12-14). */
const NOW_ROWS: { key: keyof VisitCounts['now']; label: string }[] = [
  { key: 'site', label: 'On the site now' },
  { key: 'admin', label: 'On the admin pages now' },
]

/** How many people the site reaches (D26). */
export function VisitorsCard() {
  const [counts, setCounts] = useState<VisitCounts | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    // Looked at again while showing, so the counts right now stay right.
    const load = () =>
      api.visits().then(
        (loaded) => {
          if (!current) return
          setCounts(loaded)
          setFailed(false)
        },
        // A later look that fails keeps the counts already shown.
        () => current && setFailed(true),
      )
    void load()
    const stop = whileShown(() => void load())
    return () => {
      current = false
      stop()
    }
  }, [])

  const shown = (count: VisitCount | undefined, field: keyof VisitCount) =>
    count ? number.format(count[field]) : '…'
  const visits = (count: VisitCount | undefined) =>
    count
      ? `${number.format(count.visits)} ${count.visits === 1 ? 'visit' : 'visits'}`
      : undefined

  const unloaded = failed && counts === null
  // Closed, today's people and who's here now.
  const summary = unloaded
    ? VisitorsWords.FAILED
    : counts &&
      `${VisitorsWords.today(counts.today.visitors)}, ${number.format(counts.now.site)} on the site now`

  return (
    <AdminSection
      id={AdminSectionId.VISITORS}
      title={VisitorsWords.HEADING}
      summary={summary}
      className="visitors"
    >
      {unloaded ? (
        <p className="admin-card__note">{VisitorsWords.FAILED}</p>
      ) : (
        <>
          {/* The people, with their visits under them (user, 2026-12-15). */}
          <Totals
            totals={PERIODS.map(({ key, label }) => ({
              label,
              count: shown(counts?.[key], 'visitors'),
              detail: visits(counts?.[key]),
            }))}
          />
          {NOW_ROWS.map(({ key, label }) => (
            <p key={key} className="visitors__alerts">
              <span>{label}</span>
              <strong>{counts ? number.format(counts.now[key]) : '…'}</strong>
            </p>
          ))}
          <p className="visitors__alerts">
            <span>Getting alerts</span>
            <strong>{counts ? number.format(counts.alerts) : '…'}</strong>
          </p>
        </>
      )}
      <AboutThis>
        A visit is one look at the site. Visitors are people, counted once a
        day, so someone who comes back on another day counts again. Your admin
        pages aren't counted. On the site now and on the admin pages now are the
        people with a page open in the last {HERE_MS / 60_000} minutes, you
        included. Getting alerts is the phones and computers with alerts turned
        on right now.
      </AboutThis>
    </AdminSection>
  )
}
