import { useEffect, useId, useRef, useState } from 'react'
import { formatTrackDate } from '../../../shared/trackTime'
import type { Race } from '../../../shared/track'
import type { UsaBmxRaces as BothWays } from '../../../shared/usaBmxRequests'
import { api, messageOf } from '../../api'
import { Sheet } from '../../components/Sheet'
import { plural } from './tools'

export const UsaBmxWords = {
  HEADING: 'USA BMX',
  CHECKING: 'Checking USA BMX…',
  ALL_THERE:
    "Every local race coming up is on USA BMX, and USA BMX has none that aren't here.",
  missing: (n: number) =>
    `${plural(n, 'local race')} here ${n === 1 ? "isn't" : "aren't"} on USA BMX yet`,
  extra: (n: number) =>
    `${plural(n, 'race')} on USA BMX ${n === 1 ? "isn't" : "aren't"} here`,
  MISSING_TITLE: 'Here, not on USA BMX',
  EXTRA_TITLE: 'On USA BMX, not here',
  NONE: 'None.',
  WHAT: "Single-point local races, with registration during the race's practice and no fees. USA BMX approves each before it shows on their event list.",
  EXTRA_WHAT:
    "USA BMX doesn't let a track delete a race, so cancelling sets it to Cancelled there. To keep one, add it to the calendar here instead.",
  send: (n: number) => `Send ${plural(n, 'race')} to USA BMX`,
  CANCEL: 'Cancel on USA BMX',
  confirmCancel: (date: string) =>
    `Cancel ${formatTrackDate(date)} on USA BMX?`,
  YES_CANCEL: 'Yes, cancel it',
  KEEP: 'Keep it',
} as const

/** Where a race stands in the pane, once something's been done with it. */
export const UsaBmxProgress = {
  SENDING: 'Sending…',
  SENT: 'On USA BMX now',
  SEND_FAILED: "Couldn't send",
  CANCELLING: 'Cancelling…',
  CANCELLED: 'Cancelled on USA BMX',
  CANCEL_FAILED: "Couldn't cancel",
} as const
type Progress = (typeof UsaBmxProgress)[keyof typeof UsaBmxProgress]
const Progress = UsaBmxProgress

/** What the card knows: still looking, both lists, or why not. */
type Look = BothWays | { problem: string } | null

/** What changes which races USA BMX needs: not a refresh of the same ones. */
const scheduleKey = (races: readonly Race[]) =>
  races
    .map((r) => [
      r.date,
      r.state,
      r.points,
      r.practiceStart,
      r.practiceEnd,
      r.postponedTo,
    ])
    .join(';')

/** Where each race in one list stands, by date. */
type Steps = Record<string, Progress>

/** The dates listed, with any a step has moved off the list kept on it. */
const listedWith = (dates: readonly string[], steps: Steps) =>
  [...new Set([...dates, ...Object.keys(steps)])].sort()

/**
 * The track's races against USA BMX's, both ways (user, 2026-12-14 and
 * 2026-12-15; PLAN D41): the card counts them, and tapping a count opens a
 * pane listing them, where races go to USA BMX one at a time and a race USA
 * BMX has that this calendar doesn't can be cancelled there. It looks again
 * when the schedule changes and after each step.
 */
export function UsaBmxRaces({ races }: { races: readonly Race[] }) {
  const headingId = useId()
  const [look, setLook] = useState<Look>(null)
  /** The last lists read, kept in the pane if a look after a step fails. */
  const [listed, setListed] = useState<BothWays | null>(null)
  const [looks, setLooks] = useState(0)
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  /** Where focus goes on closing once the count tapped has gone. */
  const heading = useRef<HTMLHeadingElement>(null)
  const key = scheduleKey(races)

  useEffect(() => {
    let current = true
    api.usaBmxRaces().then(
      (both) => {
        if (!current) return
        setLook(both)
        setListed(both)
      },
      (error: unknown) => current && setLook({ problem: messageOf(error) }),
    )
    return () => {
      current = false
    }
  }, [key, looks])

  const count = (words: string, n: number) =>
    n > 0 && (
      <button
        type="button"
        className="usa-bmx__count"
        aria-haspopup="dialog"
        onClick={(event) => {
          opener.current = event.currentTarget
          setOpen(true)
        }}
      >
        {words}
      </button>
    )

  return (
    <section className="admin-card usa-bmx" aria-labelledby={headingId}>
      <h2
        id={headingId}
        ref={heading}
        tabIndex={-1}
        className="admin-card__title"
      >
        {UsaBmxWords.HEADING}
      </h2>
      {look === null ? (
        <p className="admin-card__note">{UsaBmxWords.CHECKING}</p>
      ) : 'problem' in look ? (
        <p className="admin-card__note">{look.problem}</p>
      ) : look.missing.length + look.extra.length === 0 ? (
        <p className="admin-card__note">{UsaBmxWords.ALL_THERE}</p>
      ) : (
        <div className="usa-bmx__counts">
          {count(UsaBmxWords.missing(look.missing.length), look.missing.length)}
          {count(UsaBmxWords.extra(look.extra.length), look.extra.length)}
        </div>
      )}
      {open && listed && (
        <Sheet
          heading={UsaBmxWords.HEADING}
          returnFocus={heading}
          onClose={() => setOpen(false)}
        >
          <BothWaysPane both={listed} onDone={() => setLooks((n) => n + 1)} />
        </Sheet>
      )}
    </section>
  )
}

/** The two lists, and what can be done about each. */
function BothWaysPane({
  both,
  onDone,
}: {
  both: BothWays
  onDone: () => void
}) {
  const missingId = useId()
  const extraId = useId()
  const [sends, setSends] = useState<Steps>({})
  const [cancels, setCancels] = useState<Steps>({})
  const [asking, setAsking] = useState<string | null>(null)
  const [working, setWorking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  /** The yes to a cancel, focused once as it shows. */
  const yesButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (asking !== null) yesButton.current?.focus()
  }, [asking])
  /** Each race's Cancel button, to come back to on Keep it. */
  const cancelButtons = useRef(new Map<string, HTMLButtonElement>())
  /** Off once the pane closes: a run stops at the next race. */
  const shown = useRef(true)
  useEffect(() => {
    shown.current = true
    return () => {
      shown.current = false
    }
  }, [])

  /** Each date in turn, stopping at the first that doesn't go. */
  const oneAtATime = async (
    dates: readonly string[],
    step: (date: string) => Promise<boolean>,
    setSteps: (change: (was: Steps) => Steps) => void,
    [going, gone, failed]: readonly [Progress, Progress, Progress],
  ) => {
    const mark = (date: string, now: Progress) =>
      setSteps((was) => ({ ...was, [date]: now }))
    setWorking(true)
    setProblem(null)
    try {
      for (const date of dates) {
        if (!shown.current) break
        mark(date, going)
        let went = false
        try {
          went = await step(date)
        } catch (error) {
          setProblem(messageOf(error))
        }
        mark(date, went ? gone : failed)
        if (!went) break
      }
    } finally {
      setWorking(false)
      onDone()
    }
  }

  const toSend = both.missing.map((race) => race.date)
  const send = () =>
    void oneAtATime(
      toSend,
      async (date) => (await api.sendUsaBmxRaces([date])).sent.includes(date),
      setSends,
      [Progress.SENDING, Progress.SENT, Progress.SEND_FAILED],
    )
  const cancel = (date: string) => {
    setAsking(null)
    void oneAtATime(
      [date],
      async (one) =>
        (await api.cancelUsaBmxRaces([one])).cancelled.includes(one),
      setCancels,
      [Progress.CANCELLING, Progress.CANCELLED, Progress.CANCEL_FAILED],
    )
  }

  const missing = listedWith(toSend, sends)
  const extra = listedWith(both.extra, cancels)

  return (
    <div className="usa-bmx__pane">
      <h3 id={missingId}>{UsaBmxWords.MISSING_TITLE}</h3>
      {missing.length === 0 ? (
        <p className="admin-card__note">{UsaBmxWords.NONE}</p>
      ) : (
        <>
          <ul className="usa-bmx__list" aria-labelledby={missingId}>
            {missing.map((date) => (
              <li key={date}>
                <span>{formatTrackDate(date)}</span>
                {sends[date] && (
                  <span className="usa-bmx__state">{sends[date]}</span>
                )}
              </li>
            ))}
          </ul>
          <p className="admin-card__note">{UsaBmxWords.WHAT}</p>
          {toSend.length > 0 && (
            <button
              type="button"
              className="button button--plate"
              disabled={working}
              onClick={send}
            >
              {UsaBmxWords.send(toSend.length)}
            </button>
          )}
        </>
      )}

      <h3 id={extraId}>{UsaBmxWords.EXTRA_TITLE}</h3>
      {extra.length === 0 ? (
        <p className="admin-card__note">{UsaBmxWords.NONE}</p>
      ) : (
        <>
          <ul className="usa-bmx__list" aria-labelledby={extraId}>
            {extra.map((date) => (
              <li key={date}>
                <span>{formatTrackDate(date)}</span>
                {cancels[date] ? (
                  <span className="usa-bmx__state">{cancels[date]}</span>
                ) : (
                  <button
                    ref={(button) => {
                      if (button) cancelButtons.current.set(date, button)
                      else cancelButtons.current.delete(date)
                    }}
                    type="button"
                    className="pill"
                    aria-expanded={asking === date}
                    disabled={working}
                    onClick={() => setAsking(asking === date ? null : date)}
                  >
                    {UsaBmxWords.CANCEL}
                  </button>
                )}
                {asking === date && (
                  <span className="usa-bmx__ask">
                    <span>{UsaBmxWords.confirmCancel(date)}</span>
                    <button
                      ref={yesButton}
                      type="button"
                      className="pill"
                      disabled={working}
                      onClick={() => cancel(date)}
                    >
                      {UsaBmxWords.YES_CANCEL}
                    </button>
                    <button
                      type="button"
                      className="pill"
                      onClick={() => {
                        setAsking(null)
                        cancelButtons.current.get(date)?.focus()
                      }}
                    >
                      {UsaBmxWords.KEEP}
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="admin-card__note">{UsaBmxWords.EXTRA_WHAT}</p>
        </>
      )}
      {problem && (
        <p className="admin-card__note" role="status">
          {problem}
        </p>
      )}
    </div>
  )
}
