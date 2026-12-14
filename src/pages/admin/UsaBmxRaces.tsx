import { useEffect, useId, useState } from 'react'
import { formatTrackDate } from '../../../shared/trackTime'
import type { Race } from '../../../shared/track'
import { MOST_SENT, type UsaBmxRace } from '../../../shared/usaBmxRequests'
import { api, messageOf } from '../../api'
import { plural, type AdminTools } from './tools'

export const UsaBmxWords = {
  HEADING: 'USA BMX',
  CHECKING: 'Checking USA BMX…',
  ALL_THERE: 'Every local race coming up is on USA BMX.',
  WHAT: "Single-point local races, with registration during the race's practice and no fees. USA BMX approves each before it shows on their event list.",
  missing: (n: number) =>
    `${plural(n, 'local race')} ${n === 1 ? "isn't" : "aren't"} on USA BMX yet:`,
  send: (n: number) => `Send ${plural(n, 'race')} to USA BMX`,
  sent: (n: number) => `Sent ${plural(n, 'race')} to USA BMX.`,
  failed: (date: string) =>
    `Couldn't send ${formatTrackDate(date)}. Try again.`,
} as const

/** What the card knows: still looking, the races missing, or why not. */
type Look = { missing: UsaBmxRace[] } | { problem: string } | null

/** What changes which races USA BMX needs: not a refresh of the same ones. */
const scheduleKey = (races: readonly Race[]) =>
  races
    .map((r) => [r.date, r.state, r.points, r.practiceStart, r.practiceEnd])
    .join(';')

/**
 * The races USA BMX doesn't have yet, sent with one tap (user, 2026-12-14;
 * PLAN D41). It looks again when the schedule changes and after a send.
 */
export function UsaBmxRaces({
  races,
  tools: { busy, change },
}: {
  races: readonly Race[]
  tools: Pick<AdminTools, 'busy' | 'change'>
}) {
  const headingId = useId()
  const [look, setLook] = useState<Look>(null)
  const [sends, setSends] = useState(0)
  const key = scheduleKey(races)

  useEffect(() => {
    let current = true
    api.usaBmxRaces().then(
      ({ missing }) => current && setLook({ missing }),
      (error: unknown) => current && setLook({ problem: messageOf(error) }),
    )
    return () => {
      current = false
    }
  }, [key, sends])

  const send = (missing: UsaBmxRace[]) =>
    void change(async () => {
      const { sent, failed } = await api.sendUsaBmxRaces(
        missing.map((race) => race.date),
      )
      // Checking again: nothing to tap until it's known what's left.
      setLook(null)
      setSends((n) => n + 1)
      const said = [
        sent.length > 0 && UsaBmxWords.sent(sent.length),
        failed && UsaBmxWords.failed(failed),
      ].filter(Boolean)
      return { text: said.join(' ') || UsaBmxWords.ALL_THERE }
    })

  return (
    <section className="admin-card usa-bmx" aria-labelledby={headingId}>
      <h2 id={headingId} className="admin-card__title">
        {UsaBmxWords.HEADING}
      </h2>
      {look === null ? (
        <p className="admin-card__note">{UsaBmxWords.CHECKING}</p>
      ) : 'problem' in look ? (
        <p className="admin-card__note">{look.problem}</p>
      ) : look.missing.length === 0 ? (
        <p className="admin-card__note">{UsaBmxWords.ALL_THERE}</p>
      ) : (
        <>
          <p>{UsaBmxWords.missing(look.missing.length)}</p>
          <ul className="usa-bmx__dates">
            {look.missing.map((race) => (
              <li key={race.date}>{formatTrackDate(race.date)}</li>
            ))}
          </ul>
          <p className="admin-card__note">{UsaBmxWords.WHAT}</p>
          <button
            type="button"
            className="button button--quiet"
            disabled={busy}
            // The most one tap can send; the next tap sends the rest.
            onClick={() => send(look.missing.slice(0, MOST_SENT))}
          >
            {UsaBmxWords.send(Math.min(look.missing.length, MOST_SENT))}
          </button>
        </>
      )}
    </section>
  )
}
