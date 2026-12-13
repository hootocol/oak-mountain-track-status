import { formatUpdated } from '../../shared/trackTime'

const LastCheckedWords = {
  NOTE: (when: string) =>
    `Can't refresh right now: last checked ${when}. Check again before you go.`,
} as const

/**
 * Under what a rider's phone showed last, when the site can't be reached
 * now (user, 2026-12-13): when it was checked, so an old answer isn't taken
 * for a fresh one.
 */
export function LastChecked({
  error,
  checkedAt,
  now,
}: {
  error: string | null
  checkedAt: string | null
  now: Date
}) {
  if (!error || !checkedAt) return null
  return (
    <p className="last-checked" role="status">
      {LastCheckedWords.NOTE(formatUpdated(checkedAt, now))}
    </p>
  )
}
