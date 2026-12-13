import { useState } from 'react'
import { CONTACT } from '../../shared/contact'
import { formatUpdated } from '../../shared/trackTime'

const CantReachWords = {
  STALE: (when: string) =>
    `Can't refresh right now. This is from ${when}, so it may have changed.`,
  STILL: 'Tried again, but still no luck.',
  AGAIN: 'Try again',
  CHECKING: 'Checking…',
  CALL: (phone: string) => `Call ${phone}`,
} as const

/**
 * When a rider's phone can't reach the site (weak signal at the park; user,
 * 2026-12-13): what's wrong, how old any status shown is, and what to do
 * about it: try again, or call the track, which often works when data
 * doesn't.
 */
export function CantReach({
  error,
  checkedAt,
  now,
  onRetry,
}: {
  error: string | null
  /** When the status showing was loaded, if one is. */
  checkedAt: string | null
  now: Date
  onRetry: () => Promise<void>
}) {
  const [checking, setChecking] = useState(false)
  const [tried, setTried] = useState(false)
  if (!error) return null

  const retry = async () => {
    setChecking(true)
    await onRetry()
    setChecking(false)
    setTried(true)
  }

  return (
    <div className="cant-reach" role="status">
      <p>
        {tried && `${CantReachWords.STILL} `}
        {checkedAt
          ? CantReachWords.STALE(formatUpdated(checkedAt, now))
          : error}
      </p>
      <div className="cant-reach__actions">
        <button
          type="button"
          className="cant-reach__again"
          disabled={checking}
          onClick={() => void retry()}
        >
          {checking ? CantReachWords.CHECKING : CantReachWords.AGAIN}
        </button>
        <a className="cant-reach__call" href={CONTACT.phoneLink}>
          {CantReachWords.CALL(CONTACT.phone)}
        </a>
      </div>
    </div>
  )
}
