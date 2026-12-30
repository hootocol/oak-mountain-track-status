import {
  ClosureProblem,
  closureFixProblem,
  type StatusRecord,
} from '../shared/closures'
import { TrackStatus } from '../shared/track'
import { Problem } from './routes/http'

/** What a fix does to the status changes kept: rows rewritten or taken out. */
export const OpKind = { UPDATE: 'update', DELETE: 'delete' } as const

export type Op =
  | {
      kind: typeof OpKind.UPDATE
      id: number
      status?: TrackStatus
      changedAt?: string
    }
  | { kind: typeof OpKind.DELETE; id: number }

/** Where the run of changes with the same status as `log[at]` ends, past its last. */
function runEnd(log: readonly StatusRecord[], at: number): number {
  let end = at + 1
  while (end < log.length && log[end].status === log[at].status) end++
  return end
}

/**
 * A closure's changes in the log, oldest first: its first (the one it's named
 * by), the repeats that refreshed it (D5), and the change that ended it, if
 * it has ended. Around it, the runs either side: the one before, from its
 * first change, and the one it ended in, the change that ended it and that
 * status's repeats. Those repeats bound nothing of their own (review,
 * 2026-12-30): a fix may move past them, and they go.
 */
function findRun(log: readonly StatusRecord[], id: number) {
  const first = log.findIndex((r) => r.id === id)
  const start = log[first]
  if (
    !start ||
    start.status === TrackStatus.OPEN ||
    log[first - 1]?.status === start.status
  )
    throw new Problem(404, ClosureProblem.NOT_FOUND)
  const end = runEnd(log, first)
  let beforeAt = first - 1
  while (beforeAt > 0 && log[beforeAt - 1].status === log[beforeAt].status)
    beforeAt--
  const afterAt = end < log.length ? runEnd(log, end) : end
  return {
    start,
    before: log[beforeAt] ?? null,
    beforeRepeats: beforeAt < 0 ? [] : log.slice(beforeAt + 1, first),
    repeats: log.slice(first + 1, end),
    ended: log[end] ?? null,
    endedRepeats: log.slice(end + 1, afterAt),
    after: log[afterAt] ?? null,
  }
}

const later = (a: string, b: string) => Date.parse(a) > Date.parse(b)

/** The status the log ends on once a fix is made: what the track's status becomes. */
export function statusAfter(
  log: readonly StatusRecord[],
  ops: readonly Op[],
): TrackStatus | null {
  const gone = new Set(
    ops.filter((op) => op.kind === OpKind.DELETE).map((op) => op.id),
  )
  const last = log.filter((r) => !gone.has(r.id)).at(-1)
  if (!last) return null
  const set = ops.find(
    (op) => op.kind === OpKind.UPDATE && op.id === last.id && op.status,
  )
  return set?.kind === OpKind.UPDATE && set.status ? set.status : last.status
}

/**
 * The rows to rewrite for a fix to a closure (user, 2026-12-30): its first
 * change takes the reason and start, the one that ended it the new end. It
 * stays between the changes either side, so the log keeps its order. A
 * finished closure's repeats go, since they'd say it was set again at times
 * that may now be outside it; the closure going on now keeps those still
 * inside it, as the status's "since" may rest on one.
 */
export function planEdit(
  log: readonly StatusRecord[],
  id: number,
  fix: { reason: unknown; from: unknown; to: unknown },
  now: Date,
): Op[] {
  const run = findRun(log, id)
  const isGoing = run.ended === null
  const problem = closureFixProblem(fix, isGoing)
  if (problem)
    throw new Problem(
      problem === ClosureProblem.STILL_CLOSED ? 409 : 400,
      problem,
    )
  const reason = fix.reason as TrackStatus
  const from = new Date(fix.from as string).toISOString()
  const to = fix.to === null ? null : new Date(fix.to as string).toISOString()
  const nowAt = now.toISOString()
  if (later(from, nowAt) || (to !== null && later(to, nowAt)))
    throw new Problem(400, ClosureProblem.FUTURE)
  if (
    (run.before && !later(from, run.before.changedAt)) ||
    (to !== null && run.after && !later(run.after.changedAt, to))
  )
    throw new Problem(409, ClosureProblem.OVERLAP)
  const ops: Op[] = [
    { kind: OpKind.UPDATE, id: run.start.id, status: reason, changedAt: from },
  ]
  for (const repeat of run.repeats)
    ops.push(
      isGoing && later(repeat.changedAt, from)
        ? { kind: OpKind.UPDATE, id: repeat.id, status: reason }
        : { kind: OpKind.DELETE, id: repeat.id },
    )
  if (run.ended && to !== null)
    ops.push({ kind: OpKind.UPDATE, id: run.ended.id, changedAt: to })
  // The repeats either side that the closure now covers.
  for (const repeat of run.endedRepeats)
    if (to !== null && !later(repeat.changedAt, to))
      ops.push({ kind: OpKind.DELETE, id: repeat.id })
  for (const repeat of run.beforeRepeats)
    if (!later(from, repeat.changedAt))
      ops.push({ kind: OpKind.DELETE, id: repeat.id })
  return ops
}

/**
 * The rows to rewrite to delete a closure set by mistake: its changes go. One
 * that followed another closure becomes Open instead, so the two either
 * side don't run together into one; so does one the log began with, so the
 * log still begins then (review, 2026-12-30). The closure going on now can't
 * go: the status buttons end it.
 */
export function planDelete(log: readonly StatusRecord[], id: number): Op[] {
  const run = findRun(log, id)
  if (run.ended === null) throw new Problem(409, ClosureProblem.STILL_CLOSED)
  const keepsItsPlace =
    run.before === null || run.before.status !== TrackStatus.OPEN
  return [
    keepsItsPlace
      ? { kind: OpKind.UPDATE, id: run.start.id, status: TrackStatus.OPEN }
      : { kind: OpKind.DELETE, id: run.start.id },
    ...run.repeats.map((r) => ({ kind: OpKind.DELETE, id: r.id }) as const),
  ]
}
