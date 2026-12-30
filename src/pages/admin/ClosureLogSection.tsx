import { useEffect, useRef, useState } from 'react'
import {
  ClosureProblem,
  closureFixProblem,
  type Closure,
  type ClosureFix,
} from '../../../shared/closures'
import {
  CLOSURE_REASON,
  TrackStatus,
  type ClosedStatus,
} from '../../../shared/track'
import {
  isClockTime,
  isTrackDate,
  trackDate,
  trackInstant,
  trackTimeOfDay,
} from '../../../shared/trackTime'
import { api, type ClosureLog, type FixedLog } from '../../api'
import { ClosureLine } from '../../components/ClosureLine'
import { AdminSection } from './AdminSection'
import { AdminSectionId } from './sectionKey'
import { plural, type AdminTools } from './tools'

const ClosureLogWords = {
  HEADING: 'Closure log',
  NOTE: "Fix a closure's reason or times, or delete one set by mistake. Riders see the change on the log and the chart at once.",
  NONE: 'No closures yet.',
  FAILED: "Couldn't load the closure log.",
  count: (n: number) => `${plural(n, 'closure')} on the log`,
  FORM: 'Fix the closure',
  REASON: 'Reason',
  CLOSED: 'Closed',
  REOPENED: 'Reopened',
  GOING:
    'The closure going on now can have its reason or start fixed. To reopen, use the status buttons on Today.',
  SAVE: 'Save closure',
  CANCEL: 'Cancel',
  EDIT: 'Edit',
  DELETE: 'Delete',
  ASK_DELETE:
    'Delete this closure? It comes off the log and the chart for good.',
  YES_DELETE: 'Delete closure',
  KEEP: 'Keep it',
  SAVED: 'Saved. Riders see the fixed closure on the log and the chart.',
  DELETED: 'Deleted the closure.',
} as const

const REASONS: ClosedStatus[] = [
  TrackStatus.CLOSED_WET,
  TrackStatus.CLOSED_TRACK_WORK,
]

/** A closure's moment in the form's inputs: the track's date and time. */
const inputsOf = (instant: string) => {
  const at = new Date(instant)
  return { date: trackDate(at), time: trackTimeOfDay(at) }
}

/**
 * The form's date and time as an instant, or null if either isn't filled in.
 * Left as it was, it's the instant as kept, to the second: the form shows only
 * the minute, and moving a time back a few seconds could take it past the
 * change before.
 */
const instantOf = (
  { date, time }: { date: string; time: string },
  was: string,
) => {
  const kept = inputsOf(was)
  if (date === kept.date && time === kept.time) return was
  return isTrackDate(date) && isClockTime(time)
    ? trackInstant(date, time)
    : null
}

/**
 * The closure log on Today, to fix a closure's reason or times or delete one
 * set by mistake (user, 2026-12-30): folded, so the tabs stay as they are.
 */
export function ClosureLogSection({ tools }: { tools: AdminTools }) {
  const { reply, busy, change, update } = tools
  const [log, setLog] = useState<ClosureLog | null>(null)
  const [failed, setFailed] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)
  const [deleting, setDeleting] = useState<number | null>(null)

  // Again whenever the status changes: setting it may start or end one.
  const statusAt = reply.status?.changedAt
  const status = reply.status?.status
  // Each fix saved counts, so a reload asked before one doesn't put the older
  // log back, or call it unloaded, when it answers after it (review,
  // 2026-12-30). A fix turned away leaves the reload to answer.
  const fixes = useRef(0)
  useEffect(() => {
    let current = true
    const asked = fixes.current
    const isStale = () => !current || fixes.current !== asked
    api.closures().then(
      (loaded) => {
        if (isStale()) return
        setLog(loaded)
        setFailed(false)
      },
      () => !isStale() && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [statusAt, status])

  const summary = failed
    ? ClosureLogWords.FAILED
    : log === null
      ? 'Loading…'
      : log.closures.length === 0
        ? ClosureLogWords.NONE
        : ClosureLogWords.count(log.closures.length)

  /** A fix saved: the log and the status it leaves. */
  const fixed = (reply: FixedLog) => {
    fixes.current++
    setLog(reply)
    setFailed(false)
    update((r) => ({ ...r, status: reply.status }))
  }

  const save = async (id: number, fix: ClosureFix) => {
    await change(async () => {
      fixed(await api.fixClosure(id, fix))
      setEditing(null)
      return { text: ClosureLogWords.SAVED }
    })
  }

  const remove = async (id: number) => {
    await change(async () => {
      fixed(await api.deleteClosure(id))
      setDeleting(null)
      return { text: ClosureLogWords.DELETED }
    })
  }

  return (
    <AdminSection
      id={AdminSectionId.CLOSURE_LOG}
      title={ClosureLogWords.HEADING}
      summary={summary}
    >
      <p className="admin-card__note">{ClosureLogWords.NOTE}</p>
      {failed && <p role="alert">{ClosureLogWords.FAILED}</p>}
      {log?.closures.length === 0 && (
        <p className="muted">{ClosureLogWords.NONE}</p>
      )}
      {log && log.closures.length > 0 && (
        <ol className="closure-lines" aria-label={ClosureLogWords.HEADING}>
          {log.closures.map((closure) => (
            <ClosureLine key={closure.id} closure={closure}>
              {editing === closure.id ? (
                <ClosureForm
                  key={`${closure.from}-${closure.to}`}
                  closure={closure}
                  tools={tools}
                  onSave={(fix) => void save(closure.id, fix)}
                  onCancel={() => setEditing(null)}
                />
              ) : deleting === closure.id ? (
                <div className="closure-ask">
                  <p>{ClosureLogWords.ASK_DELETE}</p>
                  <div className="closure-actions">
                    <button
                      type="button"
                      className="button button--danger"
                      disabled={busy}
                      onClick={() => void remove(closure.id)}
                    >
                      {ClosureLogWords.YES_DELETE}
                    </button>
                    <button
                      type="button"
                      className="button button--quiet"
                      onClick={() => setDeleting(null)}
                    >
                      {ClosureLogWords.KEEP}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="closure-actions">
                  <button
                    type="button"
                    className="button button--quiet"
                    disabled={busy}
                    onClick={() => {
                      setDeleting(null)
                      setEditing(closure.id)
                    }}
                  >
                    {ClosureLogWords.EDIT}
                  </button>
                  {/* The one going on now ends by the status buttons. */}
                  {closure.to !== null && (
                    <button
                      type="button"
                      className="button button--danger"
                      disabled={busy}
                      onClick={() => {
                        setEditing(null)
                        setDeleting(closure.id)
                      }}
                    >
                      {ClosureLogWords.DELETE}
                    </button>
                  )}
                </div>
              )}
            </ClosureLine>
          ))}
        </ol>
      )}
    </AdminSection>
  )
}

/** A closure's reason and times, to fix; the one going on now has no end. */
function ClosureForm({
  closure,
  tools,
  onSave,
  onCancel,
}: {
  closure: Closure
  tools: AdminTools
  onSave: (fix: ClosureFix) => void
  onCancel: () => void
}) {
  const isGoing = closure.to === null
  const [reason, setReason] = useState<ClosedStatus>(closure.reason)
  const [from, setFrom] = useState(() => inputsOf(closure.from))
  const [to, setTo] = useState(() =>
    closure.to === null ? null : inputsOf(closure.to),
  )

  const submit = () => {
    const fix = {
      reason,
      from: instantOf(from, closure.from),
      to: to === null || closure.to === null ? null : instantOf(to, closure.to),
    }
    if (fix.from === null || (!isGoing && fix.to === null))
      return tools.refuse(ClosureProblem.TIMES)
    const problem = closureFixProblem(fix, isGoing)
    if (problem) return tools.refuse(problem)
    onSave(fix as ClosureFix)
  }

  const moment = (
    label: string,
    value: { date: string; time: string },
    set: (value: { date: string; time: string }) => void,
  ) => (
    <div className="closure-form__field">
      <span className="closure-form__label">{label}</span>
      <input
        type="date"
        aria-label={`${label}, date`}
        value={value.date}
        onChange={(e) => set({ ...value, date: e.target.value })}
      />
      <input
        type="time"
        aria-label={`${label}, time`}
        value={value.time}
        onChange={(e) => set({ ...value, time: e.target.value })}
      />
    </div>
  )

  return (
    <fieldset className="closure-form">
      <legend className="sr-only">{ClosureLogWords.FORM}</legend>
      <div className="closure-form__field">
        <span className="closure-form__label">{ClosureLogWords.REASON}</span>
        <div className="pills" role="group" aria-label={ClosureLogWords.REASON}>
          {REASONS.map((r) => (
            <button
              key={r}
              type="button"
              className="pill"
              aria-pressed={reason === r}
              onClick={() => setReason(r)}
            >
              {CLOSURE_REASON[r]}
            </button>
          ))}
        </div>
      </div>
      {moment(ClosureLogWords.CLOSED, from, setFrom)}
      {to !== null && moment(ClosureLogWords.REOPENED, to, setTo)}
      {isGoing && <p className="muted">{ClosureLogWords.GOING}</p>}
      <div className="closure-actions">
        <button
          type="button"
          className="button button--dark"
          disabled={tools.busy}
          onClick={submit}
        >
          {ClosureLogWords.SAVE}
        </button>
        <button
          type="button"
          className="button button--quiet"
          onClick={onCancel}
        >
          {ClosureLogWords.CANCEL}
        </button>
      </div>
    </fieldset>
  )
}
