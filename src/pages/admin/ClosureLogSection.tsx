import { useEffect, useRef, useState } from 'react'
import {
  ClosureProblem,
  closureFixProblem,
  closureLength,
  closureSpan,
  closureStart,
  logByMonth,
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
import { ClosureLength, ClosureReason } from '../../components/ClosureLine'
import { AdminSection } from './AdminSection'
import { AdminSectionId } from './sectionKey'
import { plural, type AdminTools } from './tools'

const ClosureLogWords = {
  HEADING: 'Closure log',
  NOTE: "Fix a closure's reason or times, or delete one set by mistake. Riders see the change on the log and the chart at once.",
  NONE: 'No closures yet.',
  FAILED: "Couldn't load the closure log.",
  MONTH: 'Month',
  // As the user picked it: "December 2026 · 5".
  monthPick: (month: string, n: number) => `${month} · ${n}`,
  older: (month: string) => `‹ ${month.slice(0, 3)}`,
  newer: (month: string) => `${month.slice(0, 3)} ›`,
  OLDEST: '‹',
  NEWEST: '›',
  NO_OLDER: 'No older month',
  NO_NEWER: 'No newer month',
  // A line read out with its parts apart, not "3:05 pm1 day".
  line: (closure: Closure) =>
    [
      CLOSURE_REASON[closure.reason],
      closureStart(closure),
      closureLength(closure),
    ].join(', '),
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
  // One month at a time, and one line open, so the section stays short
  // however long the log grows (user, 2026-12-30). No month picked is the
  // newest, and so is one whose closures are all gone.
  const [month, setMonth] = useState<string | null>(null)
  const [opened, setOpened] = useState<number | null>(null)
  const picker = useRef<HTMLSelectElement>(null)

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
    return reply
  }

  const months = log ? logByMonth(log.closures) : []
  const at = Math.max(
    0,
    months.findIndex((m) => m.month === month),
  )
  const shown = months.at(at)
  const older = months.at(at + 1)
  const newer = at > 0 ? months.at(at - 1) : undefined
  const closeAll = () => {
    setEditing(null)
    setDeleting(null)
  }
  // The newest is kept as none picked, so a new month that a closure starts
  // opens by itself, a fix saved or not (review, 2026-12-30).
  const pick = (name: string, newest: string | undefined) =>
    setMonth(name === newest ? null : name)
  const show = (name: string) => {
    pick(name, months[0]?.month)
    setOpened(null)
  }
  // An arrow pressed to the end turns off, so the picker takes the focus.
  const step = (to: number) => {
    const target = months[to]
    if (!target) return
    show(target.month)
    if (to === 0 || to === months.length - 1) picker.current?.focus()
  }

  const save = async (id: number, fix: ClosureFix) => {
    await change(async () => {
      const reply = fixed(await api.fixClosure(id, fix))
      // Its start may have moved it to another month: follow it there.
      const home = logByMonth(reply.closures).find((m) =>
        m.closures.some((c) => c.id === id),
      )
      if (home) pick(home.month, logByMonth(reply.closures)[0]?.month)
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
      {shown && (
        <>
          <div className="closure-months">
            <button
              type="button"
              className="cal__go"
              aria-label={older?.month ?? ClosureLogWords.NO_OLDER}
              disabled={!older}
              onClick={() => step(at + 1)}
            >
              {older
                ? ClosureLogWords.older(older.month)
                : ClosureLogWords.OLDEST}
            </button>
            <select
              ref={picker}
              className="closure-months__pick"
              aria-label={ClosureLogWords.MONTH}
              value={shown.month}
              onChange={(e) => show(e.target.value)}
            >
              {months.map((m) => (
                <option key={m.month} value={m.month}>
                  {ClosureLogWords.monthPick(m.month, m.closures.length)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="cal__go"
              aria-label={newer?.month ?? ClosureLogWords.NO_NEWER}
              disabled={!newer}
              onClick={() => step(at - 1)}
            >
              {newer
                ? ClosureLogWords.newer(newer.month)
                : ClosureLogWords.NEWEST}
            </button>
          </div>
          <ol className="closure-rows" aria-label={shown.month}>
            {shown.closures.map((closure) => {
              const isOpen = opened === closure.id
              return (
                <li key={closure.id} className="closure-row">
                  <button
                    type="button"
                    className="closure-row__line"
                    aria-label={ClosureLogWords.line(closure)}
                    aria-expanded={isOpen}
                    onClick={() => {
                      closeAll()
                      setOpened(isOpen ? null : closure.id)
                    }}
                  >
                    <ClosureReason closure={closure} />
                    <span className="closure-row__start">
                      {closureStart(closure)}
                    </span>
                    <ClosureLength closure={closure} />
                  </button>
                  {isOpen && (
                    <div className="closure-row__open">
                      <p className="closure-row__span">
                        {closureSpan(closure)}
                      </p>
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
                              closeAll()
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
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
        </>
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
