import { useEffect, useState, type PointerEvent } from 'react'
import {
  ACTIVITY_DAYS,
  Activity,
  CHART_DAYS,
  WEEK_DAYS,
  activityTotals,
  type ActivityDay,
  type SiteActivity,
} from '../../../shared/activity'
import { formatDayMonth } from '../../../shared/trackTime'
import { api } from '../../api'
import { AdminSection } from './AdminSection'
import { AdminSectionId } from './sectionKey'
import { Totals } from './Totals'
import { TotalsWords } from './totalsWords'

const dayLabel = formatDayMonth

const NOUN: Record<Activity, [string, string]> = {
  [Activity.RELEASES]: ['release', 'releases'],
  [Activity.PULLS]: ['pull request', 'pull requests'],
}
const NAME: Record<Activity, string> = {
  [Activity.RELEASES]: 'Releases',
  [Activity.PULLS]: 'Pull requests',
}

export const ActivityWords = {
  HEADING: 'Site updates',
  TODAY: TotalsWords.TODAY,
  WEEK: TotalsWords.lastDays(WEEK_DAYS),
  MONTH: TotalsWords.lastDays(ACTIVITY_DAYS),
  PICK: 'Show pull requests',
  LOADING: 'Loading…',
  FAILED: "The site's updates couldn't be loaded. Try again in a minute.",
  week: (releases: number) =>
    `${releases} ${NOUN[Activity.RELEASES][releases === 1 ? 0 : 1]} in the last ${WEEK_DAYS} days`,
  NO_PULLS: "GitHub couldn't be reached, so the pull requests can't be shown.",
  chart: (what: Activity) => `${NAME[what]} a day, the last ${CHART_DAYS} days`,
  readout: (date: string, count: number, what: Activity) =>
    `${dayLabel(date)}: ${count} ${NOUN[what][count === 1 ? 0 : 1]}`,
} as const

// The chart's drawing space; it scales to the card's width.
const WIDTH = 320
const HEIGHT = 150
const LEFT = 26
const RIGHT = 18
const TOP = 10
const BOTTOM = 24
/** Every this many days gets a date under the chart, counted back from today. */
const DATE_EVERY = 4

/** Today's, the last 7 days' and the last 30 days' count, over the chart. */
function ActivityTotals({
  days,
  what,
}: {
  days: ActivityDay[]
  what: Activity
}) {
  const { today, week, month } = activityTotals(days, what)
  return (
    <Totals
      totals={[
        { label: ActivityWords.TODAY, count: String(today) },
        { label: ActivityWords.WEEK, count: String(week) },
        { label: ActivityWords.MONTH, count: String(month) },
      ]}
    />
  )
}

/**
 * A line of one count a day over the last CHART_DAYS days, with a readout
 * of the day pointed at or tapped.
 */
function Chart({ days, what }: { days: ActivityDay[]; what: Activity }) {
  const [active, setActive] = useState<number | null>(null)
  const counts = days.map((day) => day[what])
  const top = Math.max(2, ...counts)
  const ticks = [...new Set([0, Math.ceil(top / 2), top])]
  const step = (WIDTH - LEFT - RIGHT) / (days.length - 1)
  const x = (i: number) => LEFT + i * step
  const y = (count: number) => TOP + (1 - count / top) * (HEIGHT - TOP - BOTTOM)

  const line = counts.map((count, i) => `${x(i)},${y(count)}`).join(' ')
  // The day nearest the finger or pointer. A touch stays with the element it
  // started on, so the day comes from where it is, not what it's over.
  const point = (event: PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    if (!box.width) return
    const at = ((event.clientX - box.left) / box.width) * WIDTH
    const day = Math.round((at - LEFT) / step)
    setActive(Math.min(days.length - 1, Math.max(0, day)))
  }
  return (
    <>
      <p className="activity__readout" aria-hidden="true">
        {active !== null &&
          ActivityWords.readout(days[active].date, counts[active], what)}
      </p>
      <svg
        className="activity__chart"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={ActivityWords.chart(what)}
        onPointerDown={point}
        onPointerMove={point}
        // A lifted finger leaves; the day it picked stays shown.
        onPointerLeave={(event) =>
          event.pointerType === 'mouse' && setActive(null)
        }
      >
        {ticks.map((tick) => (
          <g key={tick} className="activity__tick">
            <line x1={LEFT} x2={WIDTH - RIGHT} y1={y(tick)} y2={y(tick)} />
            <text x={LEFT - 6} y={y(tick)} dy="0.35em" textAnchor="end">
              {tick}
            </text>
          </g>
        ))}
        {days.map(
          (day, i) =>
            (days.length - 1 - i) % DATE_EVERY === 0 && (
              <text
                key={day.date}
                className="activity__date"
                x={x(i)}
                y={HEIGHT - 6}
                textAnchor="middle"
              >
                {dayLabel(day.date)}
              </text>
            ),
        )}
        {active !== null && (
          <line
            className="activity__cross"
            x1={x(active)}
            x2={x(active)}
            y1={TOP}
            y2={HEIGHT - BOTTOM}
          />
        )}
        <polyline className="activity__line" points={line} />
        {counts.map((count, i) => (
          <circle
            key={days[i].date}
            className={
              i === active
                ? 'activity__dot activity__dot--shown'
                : 'activity__dot'
            }
            cx={x(i)}
            cy={y(count)}
            r={i === active ? 5 : 4}
          />
        ))}
      </svg>
      <table className="sr-only">
        <caption>{ActivityWords.chart(what)}</caption>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">{NAME[what]}</th>
          </tr>
        </thead>
        <tbody>
          {days.map((day) => (
            <tr key={day.date}>
              <th scope="row">{dayLabel(day.date)}</th>
              <td>{day[what]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

/**
 * The site's releases or pull requests, at the bottom of Today, picked with
 * the slider below it (user, 2026-12-14): today's, the last 7 days' and the
 * last 30 days' count, then a day at a time over the last 14 (user, 2026-12-15).
 */
export function ActivityChart() {
  const [activity, setActivity] = useState<SiteActivity | null>(null)
  const [failed, setFailed] = useState(false)
  const [what, setWhat] = useState<Activity>(Activity.RELEASES)

  useEffect(() => {
    let current = true
    api.activity().then(
      (loaded) => current && setActivity(loaded),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [])

  const pulls = what === Activity.PULLS
  return (
    <AdminSection
      id={AdminSectionId.SITE_UPDATES}
      title={ActivityWords.HEADING}
      summary={
        activity === null
          ? failed && ActivityWords.FAILED
          : ActivityWords.week(
              activityTotals(activity.days, Activity.RELEASES).week,
            )
      }
      className="activity"
    >
      {activity === null ? (
        <p className="muted">
          {failed ? ActivityWords.FAILED : ActivityWords.LOADING}
        </p>
      ) : pulls && !activity.pullsKnown ? (
        <p className="muted">{ActivityWords.NO_PULLS}</p>
      ) : (
        <>
          <ActivityTotals days={activity.days} what={what} />
          <Chart
            key={what}
            days={activity.days.slice(-CHART_DAYS)}
            what={what}
          />
        </>
      )}
      <button
        type="button"
        role="switch"
        className="activity__pick"
        aria-label={ActivityWords.PICK}
        aria-checked={pulls}
        onClick={() => setWhat(pulls ? Activity.RELEASES : Activity.PULLS)}
      >
        <span aria-hidden="true">{NAME[Activity.RELEASES]}</span>
        <span className="activity__track" aria-hidden="true" />
        <span aria-hidden="true">{NAME[Activity.PULLS]}</span>
      </button>
    </AdminSection>
  )
}
