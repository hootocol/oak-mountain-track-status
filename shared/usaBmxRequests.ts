import { ADMIN_API } from './adminApp'
import { RacePoints } from './races'
import { isRaceOn, type Race } from './track'

/**
 * Sending the track's local races to USA BMX (user, 2026-12-14; PLAN D41):
 * each single-point race still on and not on USA BMX's schedule yet goes to
 * the track-operator admin as a Local Race, its registration the race's
 * practice, no fees ("no need to enter money"). USA BMX then approves it.
 */
export const USA_BMX_RACES_PATH = `${ADMIN_API}/usa-bmx-races`

/** A race as USA BMX takes it: registration as its own clock writes it. */
export interface UsaBmxRace {
  /** `YYYY-MM-DD`. */
  date: string
  /** `12:00 PM`. */
  registrationStart: string
  registrationEnd: string
}

/** The races not on USA BMX yet. */
export interface UsaBmxRaces {
  missing: UsaBmxRace[]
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
} as const

/** `13:30` as USA BMX's admin writes it: `1:30 PM`. */
export function usaBmxClock(time: string): string {
  const [hours, minutes] = time.split(':').map(Number)
  const half = hours >= 12 ? 'PM' : 'AM'
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${half}`
}

/**
 * The races to send: single point, still on, after `today`, and not among
 * the dates USA BMX already has.
 */
export const toSend = (
  races: readonly Race[],
  onUsaBmx: ReadonlySet<string>,
  today: string,
): UsaBmxRace[] =>
  races
    .filter(
      (race) =>
        race.date > today &&
        race.points === RacePoints.SINGLE &&
        isRaceOn(race) &&
        !onUsaBmx.has(race.date),
    )
    .map((race) => ({
      date: race.date,
      registrationStart: usaBmxClock(race.practiceStart),
      registrationEnd: usaBmxClock(race.practiceEnd),
    }))
