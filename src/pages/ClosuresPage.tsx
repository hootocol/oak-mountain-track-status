import { useEffect, useState } from 'react'
import { logByMonth } from '../../shared/closures'
import { api, messageOf, type ClosureLog } from '../api'
import { ClosureCalendar } from '../components/ClosureCalendar'
import { ClosureLine } from '../components/ClosureLine'

/**
 * Every closure (D9): a month at a time on a calendar, then each in a line,
 * newest first, by month (user, 2026-12-30).
 */
export function ClosuresPage() {
  const [log, setLog] = useState<ClosureLog | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.closures().then(setLog, (e) => setError(messageOf(e)))
  }, [])

  return (
    <div className="page">
      <h1>Closure log</h1>
      <p>Every time the track was closed, why, and for how long.</p>
      {error && <p role="alert">{error}</p>}
      {log === null && !error && <p className="muted">Loading…</p>}
      {log?.since && <ClosureCalendar log={log.closures} since={log.since} />}
      {log?.closures.length === 0 && <p className="muted">No closures yet.</p>}
      {log && log.closures.length > 0 && (
        <section aria-labelledby="every-closure">
          <h2 id="every-closure">Every closure</h2>
          {logByMonth(log.closures).map(({ month, closures }) => (
            <div key={month}>
              <h3 className="closure-month">{month}</h3>
              <ol className="closure-lines" aria-label={month}>
                {closures.map((closure) => (
                  <ClosureLine key={closure.id} closure={closure} />
                ))}
              </ol>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
