import type { ClosedStatus, StatusChange } from './track'
import { TrackStatus } from './track'

export interface Closure {
  reason: ClosedStatus
  /** ISO instants; `to` is null while the track is still closed. */
  from: string
  to: string | null
}

/**
 * The closures in a run of status changes (oldest first), newest first (D9).
 * Setting the same closure again only refreshes it (D5); a new reason starts a
 * new closure.
 */
export function closureLog(changes: readonly StatusChange[]): Closure[] {
  const log: Closure[] = []
  let current = null as Closure | null
  for (const { status, changedAt } of changes) {
    if (current?.reason === status) continue
    if (current) log.push({ ...current, to: changedAt })
    current =
      status === TrackStatus.OPEN
        ? null
        : { reason: status, from: changedAt, to: null }
  }
  if (current) log.push(current)
  return log.reverse()
}
