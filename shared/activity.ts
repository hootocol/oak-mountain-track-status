import { ADMIN_API } from './adminApp'
import { addDays, trackDate } from './trackTime'

/** The site's releases and pull requests by day, for the admin's Today. */
export const ACTIVITY_PATH = `${ADMIN_API}/activity`

/** How many days the site gives, today last: the 30-day total's (user, 2026-12-15). */
export const ACTIVITY_DAYS = 30
/** How many of them the chart draws, today last (user, 2026-12-14). */
export const CHART_DAYS = 14
/** The middle total: today and the 6 days before. */
export const WEEK_DAYS = 7

/** What the chart counts, picked below it (user, 2026-12-14). */
export const Activity = {
  RELEASES: 'releases',
  PULLS: 'pulls',
} as const
export type Activity = (typeof Activity)[keyof typeof Activity]

export interface ActivityDay {
  date: string
  releases: number
  pulls: number
}

export interface SiteActivity {
  days: ActivityDay[]
  /** False when GitHub couldn't be asked, so the pull requests are unknown. */
  pullsKnown: boolean
}

/**
 * The last ACTIVITY_DAYS days to `today`, oldest first, each with how many
 * releases went out (by their dates) and pull requests were opened (by when,
 * at the track).
 */
export function activityDays(
  today: string,
  releaseDates: readonly string[],
  pullsOpenedAt: readonly string[],
): ActivityDay[] {
  const days = Array.from({ length: ACTIVITY_DAYS }, (_, i) => ({
    date: addDays(today, i - ACTIVITY_DAYS + 1),
    releases: 0,
    pulls: 0,
  }))
  const byDate = new Map(days.map((day) => [day.date, day]))
  for (const date of releaseDates) {
    const day = byDate.get(date)
    if (day) day.releases += 1
  }
  for (const at of pullsOpenedAt) {
    const day = byDate.get(trackDate(new Date(at)))
    if (day) day.pulls += 1
  }
  return days
}

/** Today's, the last 7 days' and the last 30 days' count of one kind (user, 2026-12-15). */
export function activityTotals(
  days: readonly ActivityDay[],
  what: Activity,
): { today: number; week: number; month: number } {
  const sum = (from: readonly ActivityDay[]) =>
    from.reduce((total, day) => total + day[what], 0)
  return {
    today: days.at(-1)?.[what] ?? 0,
    week: sum(days.slice(-WEEK_DAYS)),
    month: sum(days.slice(-ACTIVITY_DAYS)),
  }
}
