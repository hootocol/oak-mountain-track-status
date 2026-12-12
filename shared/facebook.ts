import { practiceWhen } from './practice'
import { CLINIC_COACH } from './races'
import type { Race, TrackViewState } from './track'
import { TrackStatus, TrackView } from './track'
import { clockWindow, formatTrackDate, practiceWindow } from './trackTime'

const TRACK = 'Oak Mountain BMX'

const link = (url: string) => `\n\nTrack status: ${url}`

const clinicFirst = (race: Race) =>
  race.clinic
    ? `Free clinic with ${CLINIC_COACH} ${clockWindow(race.clinic.start, race.clinic.end)}. `
    : ''

const raceTimes = (race: Race) =>
  `${clinicFirst(race)}Practice & registration ${practiceWindow(race)}. Racing starts right after`

/**
 * Clinics are how new riders start (D19): clinic, then race the same day, and
 * the first race is free.
 */
const newRiders = (race: Race) =>
  race.clinic
    ? '\n\nNew riders: come to the free clinic, then race the same day. Your first race is free, and we have loaner bikes and helmets.'
    : ''

/** A ready-to-paste post for what the front page shows (D10). */
export function statusPost(view: TrackViewState, url: string): string {
  switch (view.kind) {
    case TrackView.OPEN:
      return `The ${TRACK} track is open. Come ride!${link(url)}`
    case TrackView.CLOSED:
      return view.reason === TrackStatus.CLOSED_WET
        ? `The ${TRACK} track is closed: the track is wet. Check back for updates.${link(url)}`
        : `The ${TRACK} track is closed for track work. Check back for updates.${link(url)}`
    case TrackView.RACE_DAY:
      return `It's RACE DAY at ${TRACK}! 🏁\n\n${raceTimes(view.race)}!${newRiders(view.race)}${link(url)}`
    case TrackView.PRACTICE: {
      const { practice } = view
      return `Practice is ON ${practiceWhen(practice)} at ${TRACK}! 🚴\n\n${clockWindow(practice.start, practice.end)}. See you at the track!${link(url)}`
    }
    case TrackView.NO_PRACTICE:
      return `No practice ${practiceWhen(view.practice)} at ${TRACK}. The track is still open for riding.${link(url)}`
  }
}

/** A ready-to-paste post announcing a race (D10). */
export function nextRacePost(race: Race, url: string): string {
  return `Next race at ${TRACK}: ${formatTrackDate(race.date)}! 🏁\n\n${raceTimes(race)}.${newRiders(race)}${link(url)}`
}
