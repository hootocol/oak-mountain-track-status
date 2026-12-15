import { ADMIN_API } from './adminApp'
import { RacePoints } from './races'
import { RaceState, isRaceOn, type Race } from './track'

/**
 * Sending the track's local races to USA BMX (user, 2026-12-14; PLAN D41):
 * each single-point race still on and not on USA BMX's schedule yet goes to
 * the track-operator admin as a Local Race, its registration the race's
 * practice, no fees ("no need to enter money"). USA BMX then approves it.
 */
export const USA_BMX_RACES_PATH = `${ADMIN_API}/usa-bmx-races`

/**
 * Cancelling on USA BMX a race this calendar doesn't have (user,
 * 2026-12-15): USA BMX lets a track set a race to Cancelled, not delete it.
 */
export const USA_BMX_CANCEL_PATH = `${USA_BMX_RACES_PATH}/cancel`

/** A race as USA BMX takes it: registration as its own clock writes it. */
export interface UsaBmxRace {
  /** `YYYY-MM-DD`. */
  date: string
  /** `12:00 PM`. */
  registrationStart: string
  registrationEnd: string
}

/**
 * A race on USA BMX's schedule: its own number there (null when USA BMX
 * didn't give one, so it can't be cancelled), and its day.
 */
export interface UsaBmxListed {
  id: number | null
  date: string
}

/**
 * Both ways: the races not on USA BMX yet, and the days USA BMX has a race
 * this calendar doesn't (user, 2026-12-15).
 */
export interface UsaBmxRaces {
  missing: UsaBmxRace[]
  extra: string[]
}

/** What a cancel did: the dates cancelled, and the one that failed, if any. */
export interface UsaBmxCancelled {
  cancelled: string[]
  failed: string | null
}

/** What a send did: the dates sent, and the one that failed, if any. */
export interface UsaBmxSent {
  sent: string[]
  failed: string | null
}

/**
 * Races one tap sends, at most: each is a request out, and a run has 50 on
 * Cloudflare's free plan, with a few for reading. A season is about 31.
 */
export const MOST_SENT = 40

export const UsaBmxProblem = {
  NOT_SET_UP:
    "Sending races to USA BMX isn't set up yet: it needs the USA BMX key (USABMX_TOKEN).",
  UNREACHABLE: "Couldn't reach USA BMX. Try again.",
  KEY_REFUSED:
    "USA BMX didn't accept its key (USABMX_TOKEN). Make a new one in USA BMX's admin and set it again.",
  WRONG_TRACK:
    "USA BMX's key isn't set to Oak Mountain BMX, so nothing was sent. Pick Oak Mountain BMX at the top of USA BMX's admin, then try again.",
  BAD_DATES: 'Pick the races to send.',
  BAD_CANCEL: 'Pick the races to cancel.',
} as const

/** `13:30` as USA BMX's admin writes it: `1:30 PM`. */
export function usaBmxClock(time: string): string {
  const [hours, minutes] = time.split(':').map(Number)
  const half = hours >= 12 ? 'PM' : 'AM'
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${half}`
}

/**
 * The make-up races: each on the day a postponed race moved to (D27). They
 * stay off USA BMX, which keeps the race they're for (user, 2026-12-15).
 */
const makeUps = (races: readonly Race[]) =>
  new Set(races.flatMap((race) => (race.postponedTo ? [race.postponedTo] : [])))

/**
 * The races to send: single point, still on, after `today`, not a make-up,
 * and not among the dates USA BMX already has.
 */
export function toSend(
  races: readonly Race[],
  onUsaBmx: ReadonlySet<string>,
  today: string,
): UsaBmxRace[] {
  const makeUp = makeUps(races)
  return races
    .filter(
      (race) =>
        race.date > today &&
        race.points === RacePoints.SINGLE &&
        isRaceOn(race) &&
        !makeUp.has(race.date) &&
        !onUsaBmx.has(race.date),
    )
    .map((race) => ({
      date: race.date,
      registrationStart: usaBmxClock(race.practiceStart),
      registrationEnd: usaBmxClock(race.practiceEnd),
    }))
}

/**
 * The days after `today` USA BMX has a race on that this calendar doesn't:
 * no race still on that day, of any points, nor one postponed from or to it
 * (USA BMX keeps a postponed race; user, 2026-12-15). A race cancelled here
 * isn't here. In order (user, 2026-12-15).
 */
export function notHere(
  races: readonly Race[],
  onUsaBmx: ReadonlySet<string>,
  today: string,
): string[] {
  const here = new Set<string>()
  for (const race of races) {
    if (race.state !== RaceState.CANCELLED) here.add(race.date)
    if (race.postponedTo) here.add(race.postponedTo)
  }
  return [...onUsaBmx].filter((date) => date > today && !here.has(date)).sort()
}
