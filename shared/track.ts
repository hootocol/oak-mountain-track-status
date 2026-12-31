import type { RacePoints } from './races'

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

/** The kinds of clinic before a race (user, 2026-12-31; D54). */
export const ClinicKind = { CLINIC: 'clinic', STRIDER: 'strider' } as const
export type ClinicKind = (typeof ClinicKind)[keyof typeof ClinicKind]

/** A free clinic before a race's practice & registration (D19, D54). */
export interface Clinic {
  kind: ClinicKind
  /** `HH:MM`, track time. */
  start: string
  end: string
  /** Who teaches it, as riders read it ("Coach Donna"); null for none named. */
  coach: string | null
}

/** Whether a race is still on (D27). */
export const RaceState = {
  ON: 'on',
  POSTPONED: 'postponed',
  CANCELLED: 'cancelled',
} as const
export type RaceState = (typeof RaceState)[keyof typeof RaceState]

export function isRaceState(value: unknown): value is RaceState {
  return Object.values(RaceState).includes(value as RaceState)
}

/** A race day (D6): racing starts right after practice & registration ends. */
export interface Race {
  /** The track's date, `YYYY-MM-DD`. */
  date: string
  /** `HH:MM`, track time. */
  practiceStart: string
  practiceEnd: string
  /** Its clinics, earliest first; none for no clinic (D54). */
  clinics: Clinic[]
  /** Its event name, such as "Gold Cup"; null for a regular local race. */
  name: string | null
  /** Entry, in whole dollars (0 is free); null when not set. */
  fee: number | null
  /** What a win counts for: single, double or triple (user, 2026-12-13). */
  points: RacePoints
  state: RaceState
  /** Where a postponed race moved to, once that's known. */
  postponedTo: string | null
  /**
   * For a makeup race, the date of the postponed race it makes up (user,
   * 2026-12-15; D42); null for any other race.
   */
  makeupFor: string | null
}

/** Everything about a race the admin sets for one or more dates. */
export type RaceSetup = Omit<
  Race,
  'date' | 'state' | 'postponedTo' | 'makeupFor'
>

export const isRaceOn = (race: Race) => race.state === RaceState.ON

/** The first race that's on, `from` (`YYYY-MM-DD`) on. */
export function nextRace(
  races: readonly Race[],
  from: string,
): Race | undefined {
  return races.find((race) => race.date >= from && isRaceOn(race))
}

/** A race's setup, without its date. */
export function raceSetup(race: Race): RaceSetup {
  return {
    practiceStart: race.practiceStart,
    practiceEnd: race.practiceEnd,
    clinics: race.clinics,
    name: race.name,
    fee: race.fee,
    points: race.points,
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
  | {
      kind: typeof TrackView.CLOSED
      reason: ClosedStatus
      /** Today's practice, called off, until it would have ended (user, 2026-12-22). */
      noPractice?: Practice
    }
  | { kind: typeof TrackView.RACE_DAY; race: Race }
  | { kind: typeof TrackView.PRACTICE; practice: Practice }
  | { kind: typeof TrackView.NO_PRACTICE; practice: Practice }

/**
 * The status the operator set, made race day when the track is open on a race
 * date (D4), or practice when today's practice is announced or cancelled
 * (D18), until practice ends at `time` (`HH:MM`, track time). A closure wins
 * over race day, and race day over practice. A postponed or cancelled race
 * isn't race day (D27). Before any status is set the track is open.
 */
export function trackView(
  status: TrackStatus | null,
  races: readonly Race[],
  today: string,
  practice: Practice | null = null,
  time = '00:00',
): TrackViewState {
  const practiceToday =
    practice?.date === today && time < practice.end ? practice : null
  if (status !== null && status !== TrackStatus.OPEN) {
    // Practice called off is still said on a closed track (user, 2026-12-22).
    return practiceToday !== null && !practiceToday.isOn
      ? { kind: TrackView.CLOSED, reason: status, noPractice: practiceToday }
      : { kind: TrackView.CLOSED, reason: status }
  }
  const race = races.find((r) => r.date === today && isRaceOn(r))
  if (race) return { kind: TrackView.RACE_DAY, race }
  if (practiceToday !== null) {
    const practice = practiceToday
    return practice.isOn
      ? { kind: TrackView.PRACTICE, practice }
      : { kind: TrackView.NO_PRACTICE, practice }
  }
  return { kind: TrackView.OPEN }
}
