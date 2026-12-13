import { TrackStatus, TrackView, type TrackViewState } from '../shared/track'

/** The colors of the top of the page; a closed day takes its reason's colors. */
export const Tone = { WAITING: 'waiting', RACE: 'race', OPEN: 'open' } as const

/** Who's in the drawing under the status (D20). */
export const Rider = {
  /** Open or practice: in the air over a roller. */
  JUMP: 'jump',
  /** Closed: off the bike, head down. */
  LET_DOWN: 'letDown',
  /** Closed for track work: off the bike, digging with a shovel. */
  DIG: 'dig',
  /** Race day: set at the gate on top of the start hill. */
  GATE: 'gate',
} as const
export type Rider = (typeof Rider)[keyof typeof Rider]

/** The colors of the top of the page, and the rider in the drawing. */
export function heroLook(view: TrackViewState | null): {
  tone: (typeof Tone)[keyof typeof Tone] | TrackStatus
  rider: Rider
} {
  switch (view?.kind) {
    case undefined:
      return { tone: Tone.WAITING, rider: Rider.JUMP }
    case TrackView.CLOSED:
      return {
        tone: view.reason,
        rider:
          view.reason === TrackStatus.CLOSED_TRACK_WORK
            ? Rider.DIG
            : Rider.LET_DOWN,
      }
    case TrackView.RACE_DAY:
      return { tone: Tone.RACE, rider: Rider.GATE }
    case TrackView.PRACTICE:
      return { tone: Tone.RACE, rider: Rider.JUMP }
    default:
      return { tone: Tone.OPEN, rider: Rider.JUMP }
  }
}
