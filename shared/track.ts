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

/** A free clinic before a race's practice & registration (D19). */
export interface Clinic {
  /** `HH:MM`, track time. */
  start: string
  end: string
}

/** A race day (D6): racing starts right after practice & registration ends. */
export interface Race {
  /** The track's date, `YYYY-MM-DD`. */
  date: string
  /** `HH:MM`, track time. */
  practiceStart: string
  practiceEnd: string
  clinic: Clinic | null
  /** Its event name, such as "Gold Cup"; null for a regular local race. */
  name: string | null
  /** Entry, in whole dollars (0 is free); null when not set. */
  fee: number | null
}

/** Everything about a race but its date: what the admin sets for one or more dates. */
export type RaceSetup = Omit<Race, 'date'>

/** A race's setup, without its date. */
export function raceSetup(race: Race): RaceSetup {
  return {
    practiceStart: race.practiceStart,
    practiceEnd: race.practiceEnd,
    clinic: race.clinic,
    name: race.name,
    fee: race.fee,
  }
}

/** Practice on a day (D18), announced or cancelled by the operator. */
export interface Practice {
  /** The track's date, `YYYY-MM-DD`. */
  date: string
  /** `HH:MM`, track time. */
  start: string
  end: string
  isOn: boolean
}

/** What the front page shows. */
export const TrackView = {
  OPEN: 'open',
  CLOSED: 'closed',
  RACE_DAY: 'raceDay',
  PRACTICE: 'practice',
  NO_PRACTICE: 'noPractice',
} as const
export type TrackViewState =
  | { kind: typeof TrackView.OPEN }
  | { kind: typeof TrackView.CLOSED; reason: ClosedStatus }
  | { kind: typeof TrackView.RACE_DAY; race: Race }
  | { kind: typeof TrackView.PRACTICE; practice: Practice }
  | { kind: typeof TrackView.NO_PRACTICE; practice: Practice }

/**
 * The status the operator set, made race day when the track is open on a race
 * date (D4), or practice when today's practice is announced or cancelled
 * (D18), until practice ends at `time` (`HH:MM`, track time). A closure wins
 * over race day, and race day over practice; before any status is set the
 * track is open.
 */
export function trackView(
  status: TrackStatus | null,
  races: readonly Race[],
  today: string,
  practice: Practice | null = null,
  time = '00:00',
): TrackViewState {
  if (status !== null && status !== TrackStatus.OPEN) {
    return { kind: TrackView.CLOSED, reason: status }
  }
  const race = races.find((r) => r.date === today)
  if (race) return { kind: TrackView.RACE_DAY, race }
  if (practice?.date === today && time < practice.end) {
    return practice.isOn
      ? { kind: TrackView.PRACTICE, practice }
      : { kind: TrackView.NO_PRACTICE, practice }
  }
  return { kind: TrackView.OPEN }
}
