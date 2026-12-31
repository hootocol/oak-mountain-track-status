import { hasClinics } from './clinics'
import { TRACK_NAME } from './place'
import { NO_PRACTICE_NOTE, practiceWhen } from './practice'
import {
  NEW_RIDERS_INVITE,
  raceDayLines,
  raceName,
  termsSentence,
} from './races'
import type { Race, TrackViewState } from './track'
import { TrackStatus, TrackView } from './track'
import { clockWindow, formatTrackDate } from './trackTime'

const TRACK = TRACK_NAME

const link = (url: string) => `\n\nTrack status: ${url}`

const named = (race: Race) => {
  const name = raceName(race)
  return name ? `: ${name}` : ''
}

/** A makeup says which race it makes up, then the times (D42). */
const raceTimes = (race: Race) => raceDayLines(race).join('. ')

/**
 * Clinics are how new riders start (D19): clinic, then race the same day, and
 * the first single point race is free.
 */
const newRiders = (race: Race) =>
  hasClinics(race) ? `\n\n${NEW_RIDERS_INVITE}` : ''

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
      return `It's RACE DAY at ${TRACK}${named(view.race)}! 🏁\n\n${raceTimes(view.race)}!${termsSentence(view.race)}${newRiders(view.race)}${link(url)}`
    case TrackView.PRACTICE: {
      const { practice } = view
      return `Practice is ON ${practiceWhen(practice)} at ${TRACK}! 🚴\n\n${clockWindow(practice.start, practice.end)}. See you at the track!${link(url)}`
    }
    case TrackView.NO_PRACTICE:
      return `No practice ${practiceWhen(view.practice)} at ${TRACK}. ${NO_PRACTICE_NOTE}${link(url)}`
  }
}

/** A ready-to-paste post announcing a race (D10). */
export function nextRacePost(race: Race, url: string): string {
  const name = raceName(race)
  return `Next race at ${TRACK}: ${name ? `${name}, ` : ''}${formatTrackDate(race.date)}! 🏁\n\n${raceTimes(race)}.${termsSentence(race)}${newRiders(race)}${link(url)}`
}
