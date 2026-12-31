import { useEffect, useId, useState } from 'react'
import type { RaceLeads as Leads } from '../../../shared/crew'
import { RaceWords } from '../../../shared/races'
import { byMonth, formatTrackDate } from '../../../shared/trackTime'
import { api, messageOf } from '../../api'
import { DatePlate } from '../../components/DatePlate'
import { RaceLeadWords as W } from './raceLeadWords'

/** Months shown before "Show the rest of the season". */
const FIRST_MONTHS = 2

/**
 * Race leads for every race (PLAN item 19): anyone signed in picks who
 * leads each race, themselves or another lead, even one that has a lead.
 */
export function RaceLeads({ onChange }: { onChange?: () => void } = {}) {
  const id = useId()
  const [leads, setLeads] = useState<Leads | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    let live = true
    api.raceLeads().then(
      (got) => live && setLeads(got),
      () => live && setError(W.LOAD_FAILED),
    )
    return () => {
      live = false
    }
  }, [])

  const nameOf = (leadId: number | null) =>
    leads?.leads.find((lead) => lead.id === leadId)?.name ?? null

  const pick = async (date: string, value: string) => {
    const leadId = value === '' ? null : Number(value)
    setBusy(true)
    setError(null)
    setSaid(null)
    try {
      setLeads(await api.setRaceLead(date, leadId))
      setSaid(W.saved(formatTrackDate(date), nameOf(leadId)))
      onChange?.()
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
    }
  }

  const months = leads === null ? [] : byMonth(leads.races)
  const shown = showAll ? months : months.slice(0, FIRST_MONTHS)
  const yours =
    leads?.you == null
      ? null
      : leads.races.filter((race) => race.leadId === leads.you).length

  return (
    <section className="admin-card race-leads" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="admin-card__title">
        {W.TITLE}
      </h2>
      <p className="muted">{W.INTRO}</p>
      {yours !== null && <p className="race-leads__yours">{W.yours(yours)}</p>}
      {said && (
        <p className="race-leads__said" role="status">
          {said}
        </p>
      )}
      {error && (
        <p className="race-leads__error" role="alert">
          {error}
        </p>
      )}
      {leads === null ? (
        !error && <p className="muted">{W.LOADING}</p>
      ) : leads.races.length === 0 ? (
        <p className="muted">{W.NONE}</p>
      ) : (
        shown.map(({ month, items }) => (
          <section key={month} aria-label={month}>
            <h3 className="race-leads__month">{month}</h3>
            <ul className="race-leads__list">
              {items.map((race) => {
                const when = formatTrackDate(race.date)
                return (
                  <li
                    key={race.date}
                    data-yours={
                      race.leadId !== null && race.leadId === leads.you
                    }
                  >
                    <DatePlate date={race.date} />
                    <div className="race-leads__about">
                      <span className="race-leads__name">
                        {race.name ?? RaceWords.LOCAL}
                      </span>
                      <select
                        aria-label={W.label(when)}
                        value={race.leadId ?? ''}
                        data-none={race.leadId === null}
                        disabled={busy}
                        onChange={(event) =>
                          void pick(race.date, event.target.value)
                        }
                      >
                        <option value="">{W.NO_LEAD}</option>
                        {leads.leads.map((lead) => (
                          <option key={lead.id} value={lead.id}>
                            {lead.id === leads.you
                              ? W.you(lead.name)
                              : lead.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        ))
      )}
      {!showAll && months.length > FIRST_MONTHS && (
        <button
          type="button"
          className="button button--quiet race-leads__more"
          onClick={() => setShowAll(true)}
        >
          {W.SHOW_ALL}
        </button>
      )}
      <p className="muted race-leads__note">{W.NOTE}</p>
    </section>
  )
}
