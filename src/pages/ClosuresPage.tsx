import { useEffect, useState } from 'react'
import type { Closure } from '../../shared/closures'
import { CLOSURE_REASON } from '../../shared/track'
import { formatDuration, formatInstant } from '../../shared/trackTime'
import { api, messageOf } from '../api'

/** Every closure, newest first (D9). */
export function ClosuresPage() {
  const [closures, setClosures] = useState<Closure[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.closures().then(
      (reply) => setClosures(reply.closures),
      (e) => setError(messageOf(e)),
    )
  }, [])

  return (
    <div className="page">
      <h1>Closure log</h1>
      <p>Every time the track was closed, why, and for how long.</p>
      {error && <p role="alert">{error}</p>}
      {closures === null && !error && <p className="muted">Loading…</p>}
      {closures?.length === 0 && <p className="muted">No closures yet.</p>}
      {closures && closures.length > 0 && (
        <ol className="closures" aria-label="Closures">
          {closures.map((closure) => (
            <li
              key={closure.from}
              className={`closure closure--${closure.reason}`}
            >
              <p className="closure__reason">
                {CLOSURE_REASON[closure.reason]}
              </p>
              <p>From {formatInstant(closure.from)}</p>
              {closure.to ? (
                <>
                  <p>To {formatInstant(closure.to)}</p>
                  <p className="closure__length">
                    Closed {formatDuration(closure.from, closure.to)}
                  </p>
                </>
              ) : (
                <p className="closure__length">Still closed</p>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
