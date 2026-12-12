import type { Race, TrackViewState } from './track'
import { TrackStatus, TrackView } from './track'
import { formatTrackDate, practiceWindow } from './trackTime'

const TRACK = 'Oak Mountain BMX'

const link = (url: string) => `\n\nTrack status: ${url}`

const raceTimes = (race: Race) =>
  `Practice & registration ${practiceWindow(race)}. Racing starts right after`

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
      return `It's RACE DAY at ${TRACK}! 🏁\n\n${raceTimes(view.race)}!${link(url)}`
  }
}

/** A ready-to-paste post announcing a race (D10). */
export function nextRacePost(race: Race, url: string): string {
  return `Next race at ${TRACK}: ${formatTrackDate(race.date)}! 🏁\n\n${raceTimes(race)}.${link(url)}`
}
