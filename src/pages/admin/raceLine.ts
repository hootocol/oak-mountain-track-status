import { entryPhrase, pointsPhrase } from '../../../shared/races'
import type { Race } from '../../../shared/track'
import { practiceWindow } from '../../../shared/trackTime'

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
