import { RaceWords } from '../shared/races'
import type { Race } from '../shared/track'
import { formatClock } from '../shared/trackTime'

export interface Slot {
  /** `HH:MM`, track time. */
  time: string
  what: string
  note: string
  /** The free clinic, picked out from the rest. */
  isClinic?: boolean
}

/** A race day in order: the clinic if there is one, practice, then racing. */
export function raceSlots(race: Race): Slot[] {
  return [
    ...(race.clinic
      ? [
          {
            time: race.clinic.start,
            what: RaceWords.CLINIC,
            note: `Until ${formatClock(race.clinic.end)}`,
            isClinic: true,
          },
        ]
      : []),
    {
      time: race.practiceStart,
      what: RaceWords.PRACTICE,
      note: `Until ${formatClock(race.practiceEnd)}`,
    },
    {
      time: race.practiceEnd,
      what: RaceWords.RACING,
      note: 'Right after practice',
    },
  ]
}
