import { clinicTitle } from '../shared/clinics'
import { RaceWords } from '../shared/races'
import type { Race } from '../shared/track'
import { formatClock } from '../shared/trackTime'

export interface Slot {
  /** `HH:MM`, track time. */
  time: string
  what: string
  note: string
  /** A free clinic, picked out from the rest. */
  isClinic?: boolean
}

/** A race day in order: its clinics, earliest first, practice, then racing. */
export function raceSlots(race: Race): Slot[] {
  return [
    ...race.clinics.map((clinic) => ({
      time: clinic.start,
      what: clinicTitle(clinic),
      note: `Until ${formatClock(clinic.end)}`,
      isClinic: true,
    })),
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
