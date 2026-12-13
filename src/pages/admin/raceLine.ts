import { entryPhrase, pointsPhrase } from '../../../shared/races'
import type { Race } from '../../../shared/track'
import { daysUntil, practiceWindow } from '../../../shared/trackTime'

/** `'Practice 12:00 pm to 1:30 pm · Triple points · Entry $35'`: a race at a glance. */
export function raceLine(race: Race): string {
  return (
    [
      `Practice ${practiceWindow(race)}`,
      pointsPhrase(race.points),
      ...(race.fee === null ? [] : [entryPhrase(race.fee)]),
    ]
      // Empty points: from a server rolled back to before them.
      .filter(Boolean)
      .join(' · ')
  )
}

/** `'Race today'`, `'Next race tomorrow'`, `'Next race in 8 days'`, `'… in 3 weeks'`. */
export function nextRaceWhen(today: string, date: string): string {
  const days = daysUntil(today, date)
  if (days === 0) return 'Race today'
  if (days === 1) return 'Next race tomorrow'
  if (days < 14) return `Next race in ${days} days`
  return `Next race in ${Math.round(days / 7)} weeks`
}
