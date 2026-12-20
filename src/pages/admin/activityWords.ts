import {
  ACTIVITY_DAYS,
  Activity,
  CHART_DAYS,
  WEEK_DAYS,
} from '../../../shared/activity'
import { formatDayMonth } from '../../../shared/trackTime'
import { TotalsWords } from './totalsWords'

/** The Site updates card's words, apart from the card so it hot-reloads. */
export const dayLabel = formatDayMonth

const NOUN: Record<Activity, [string, string]> = {
  [Activity.RELEASES]: ['release', 'releases'],
  [Activity.PULLS]: ['pull request', 'pull requests'],
}
export const ActivityName: Record<Activity, string> = {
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
  chart: (what: Activity) =>
    `${ActivityName[what]} a day, the last ${CHART_DAYS} days`,
  readout: (date: string, count: number, what: Activity) =>
    `${dayLabel(date)}: ${count} ${NOUN[what][count === 1 ? 0 : 1]}`,
} as const
