import { useEffect, useState } from 'react'
import {
  Grade,
  Happened,
  accuracy,
  grade,
  tally,
  type Forecast,
  type GradedDay,
} from '../../../shared/forecastAccuracy'
import { OutlookKind } from '../../../shared/outlook'
import { addDays, formatShortDate } from '../../../shared/trackTime'
import { api } from '../../api'
import { AboutThis, AdminSection } from './AdminSection'
import { AdminSectionId } from './sectionKey'
import { DayNote } from './DayNote'
import { ForecastReview } from './ForecastReview'
import type { AdminTools } from './tools'

const ForecastWords = {
  HEADING: 'Forecast accuracy',
  INTRO:
    "How the Track forecast did with the rain: likely open or likely closed (wet) against what the site showed that day. Could go either way, and closed for track work, aren't graded.",
  RIGHT_HEADING: 'How often it was right',
  DAYS_HEADING: 'The last 30 days',
  DAY: 'Day',
  HAPPENED: 'What happened',
  NONE: 'No days to check yet. Each day is checked once it has passed.',
  NO_DAYS: 'No days yet',
  FAILED: "Couldn't load the forecast's accuracy.",
  LOADING: 'Loading…',
  RIGHT: (hits: number, graded: number) => `${hits} of ${graded} right`,
  MISSES: (name: string, wet: number, dry: number) =>
    `${name}: ${wet} said likely open but it closed for rain, and ${dry} said likely closed but it stayed open.`,
  summary: (hits: number, graded: number) =>
    `The day before: ${hits} of ${graded} right in the last 30 days`,
  MISSES_HEADING: 'Misses in the last year',
  NOTE: 'A day the site showed closed for wet at any point counts as wet; one it showed open otherwise counts as open. The day before is what riders saw at noon; that morning is the 6 AM estimate from the weather.',
} as const

/** The two forecasts graded, as headed on the page. */
const FORECASTS: readonly { key: Forecast; name: string }[] = [
  { key: 'dayBefore', name: 'The day before' },
  { key: 'morning', name: 'That morning' },
]

const PERIODS = [
  { name: 'Last 7 days', days: 7 },
  { name: 'Last 30 days', days: 30 },
  { name: 'Last year', days: 365 },
] as const

/** Each forecast in a few words, to fit a phone. */
const SHORT: Record<OutlookKind, string> = {
  [OutlookKind.OPEN]: 'Open',
  [OutlookKind.UNSURE]: 'Maybe',
  [OutlookKind.WET]: 'Closed (wet)',
  [OutlookKind.WORK]: 'Closed (work)',
  [OutlookKind.UNKNOWN]: '–',
}
const HAPPENED: Record<Happened, string> = {
  [Happened.OPEN]: 'Open',
  [Happened.WET]: 'Closed (wet)',
  [Happened.WORK]: SHORT[OutlookKind.WORK],
}
const NOT_KNOWN = 'Not known'
const NO_FORECAST = '–'

const percent = new Intl.NumberFormat('en-US', { style: 'percent' })

/** One forecast for one day, marked right or wrong when graded. */
function Said({ day, forecast }: { day: GradedDay; forecast: Forecast }) {
  const said = day[forecast]
  if (said === null) return <>{NO_FORECAST}</>
  const graded = grade(said, day.happened)
  if (graded !== Grade.HIT && graded !== Grade.MISS) return <>{SHORT[said]}</>
  const hit = graded === Grade.HIT
  return (
    <>
      {SHORT[said]}{' '}
      <span
        className={`accuracy__mark accuracy__mark--${graded}`}
        aria-hidden="true"
      >
        {hit ? '✓' : '✗'}
      </span>{' '}
      <span className="sr-only">{hit ? '(right)' : '(wrong)'}</span>
    </>
  )
}

/**
 * Did the Track forecast come true? (user, 2026-12-13; PLAN D36): the share
 * right over the week, 30 days and year, for the forecast riders saw the day
 * before and the 6 AM one, the misses, and each of the last 30 days. The
 * note on today leads it, with the forecast it teaches (user, 2026-12-14:
 * "That's where it belongs").
 */
export function ForecastTab({
  tools,
}: {
  tools: Pick<AdminTools, 'today' | 'busy' | 'change'>
}) {
  const { today } = tools
  const [days, setDays] = useState<GradedDay[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    api.accuracy().then(
      (reply) => current && setDays(reply.days),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [])

  const recent = (days ?? [])
    .filter((day) => day.date >= addDays(today, -30))
    .reverse()
  const year = addDays(today, -365)
  // Closed, how the day-before forecast riders saw did this month.
  const month = days && tally(days, addDays(today, -30), FORECASTS[0].key)
  const graded = month ? month.hits + month.misses : 0
  const summary = failed
    ? ForecastWords.FAILED
    : month &&
      (graded === 0
        ? ForecastWords.NONE
        : ForecastWords.summary(month.hits, graded))

  return (
    <>
      <DayNote tools={tools} />
      <AdminSection
        id={AdminSectionId.FORECAST_ACCURACY}
        title={ForecastWords.HEADING}
        summary={summary}
        className="accuracy"
      >
        {failed ? (
          <p className="admin-card__note">{ForecastWords.FAILED}</p>
        ) : days === null ? (
          <p className="admin-card__note">{ForecastWords.LOADING}</p>
        ) : days.length === 0 ? (
          <p className="admin-card__note">{ForecastWords.NONE}</p>
        ) : (
          <>
            <table className="accuracy__table">
              <caption>{ForecastWords.RIGHT_HEADING}</caption>
              <thead>
                <tr>
                  <td />
                  {FORECASTS.map((f) => (
                    <th key={f.key} scope="col">
                      {f.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PERIODS.map((period) => (
                  <tr key={period.name}>
                    <th scope="row">{period.name}</th>
                    {FORECASTS.map((f) => {
                      const count = tally(
                        days,
                        addDays(today, -period.days),
                        f.key,
                      )
                      const share = accuracy(count)
                      return (
                        <td key={f.key}>
                          {share === null ? (
                            ForecastWords.NO_DAYS
                          ) : (
                            <>
                              <strong className="accuracy__share">
                                {percent.format(share)}
                              </strong>
                              <span className="accuracy__count">
                                {ForecastWords.RIGHT(
                                  count.hits,
                                  count.hits + count.misses,
                                )}
                              </span>
                            </>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <h3 className="accuracy__title">{ForecastWords.MISSES_HEADING}</h3>
            <ul className="accuracy__misses">
              {FORECASTS.map((f) => {
                const count = tally(days, year, f.key)
                return (
                  <li key={f.key}>
                    {ForecastWords.MISSES(
                      f.name,
                      count.saidOpenWasWet,
                      count.saidWetWasOpen,
                    )}
                  </li>
                )
              })}
            </ul>
            {recent.length > 0 && (
              <table className="accuracy__table accuracy__days">
                <caption>{ForecastWords.DAYS_HEADING}</caption>
                <thead>
                  <tr>
                    <th scope="col">{ForecastWords.DAY}</th>
                    {FORECASTS.map((f) => (
                      <th key={f.key} scope="col">
                        {f.name}
                      </th>
                    ))}
                    <th scope="col">{ForecastWords.HAPPENED}</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((day) => (
                    <tr key={day.date}>
                      <th scope="row">{formatShortDate(day.date)}</th>
                      {FORECASTS.map((f) => (
                        <td key={f.key}>
                          <Said day={day} forecast={f.key} />
                        </td>
                      ))}
                      <td>
                        {day.happened ? HAPPENED[day.happened] : NOT_KNOWN}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
        <AboutThis>
          <p>{ForecastWords.INTRO}</p>
          <p>{ForecastWords.NOTE}</p>
        </AboutThis>
      </AdminSection>
      <ForecastReview />
    </>
  )
}
