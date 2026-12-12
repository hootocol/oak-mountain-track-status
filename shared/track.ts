/** What the operator sets (D3). */
export const TrackStatus = {
  OPEN: 'open',
  CLOSED_WET: 'closed_wet',
  CLOSED_TRACK_WORK: 'closed_track_work',
} as const
export type TrackStatus = (typeof TrackStatus)[keyof typeof TrackStatus]
export type ClosedStatus = Exclude<TrackStatus, typeof TrackStatus.OPEN>

const STATUSES = new Set<string>(Object.values(TrackStatus))

export function isTrackStatus(value: unknown): value is TrackStatus {
  return typeof value === 'string' && STATUSES.has(value)
}

/** Why the track is closed, as riders see it. */
export const CLOSURE_REASON: Record<ClosedStatus, string> = {
  [TrackStatus.CLOSED_WET]: 'Wet track',
  [TrackStatus.CLOSED_TRACK_WORK]: 'Track work',
}

export interface StatusChange {
  status: TrackStatus
  /** ISO instant. */
  changedAt: string
}

/** A race day (D6): racing starts right after practice & registration ends. */
export interface Race {
  /** The track's date, `YYYY-MM-DD`. */
  date: string
  /** `HH:MM`, track time. */
  practiceStart: string
  practiceEnd: string
}

/** What the front page shows. */
export const TrackView = {
  OPEN: 'open',
  CLOSED: 'closed',
  RACE_DAY: 'raceDay',
} as const
export type TrackViewState =
  | { kind: typeof TrackView.OPEN }
  | { kind: typeof TrackView.CLOSED; reason: ClosedStatus }
  | { kind: typeof TrackView.RACE_DAY; race: Race }

/**
 * The status the operator set, made race day when the track is open on a race
 * date (D4). A closure wins over race day; before any status is set the track
 * is open.
 */
export function trackView(
  status: TrackStatus | null,
  races: readonly Race[],
  today: string,
): TrackViewState {
  if (status !== null && status !== TrackStatus.OPEN) {
    return { kind: TrackView.CLOSED, reason: status }
  }
  const race = races.find((r) => r.date === today)
  return race ? { kind: TrackView.RACE_DAY, race } : { kind: TrackView.OPEN }
}
