import { AlertTag, RACE_CHANGE_TITLE, type Alert } from './alerts'
import { MakeupWords } from './races'
import { SitePath } from './sitePages'
import { RaceState, type Race } from './track'
import { formatShortDate } from './trackTime'

/**
 * What a race's crew is told when the race changes (PLAN item 19; user,
 * 2026-12-31), date first, short to read whole on a lock screen. Tapped,
 * it opens the volunteer page, where their races are.
 */

/** The words after a change, by what the race is now. */
function changeBody(race: Pick<Race, 'state' | 'postponedTo'>): string {
  switch (race.state) {
    case RaceState.POSTPONED:
      // Its makeup may wait months, held in reserve: the crew is told again
      // once the new date is set (user, 2026-12-31).
      return race.postponedTo === null
        ? "Its new date isn't set yet. We'll tell you when it is."
        : `It's now ${formatShortDate(race.postponedTo)}. Tap to help at the new date if you're free.`
    case RaceState.CANCELLED:
      return 'Thanks for signing up. Tap to see your other races.'
    case RaceState.ON:
      return "You're on its crew again. Tap if you can't make it."
  }
}

const crewAlert = (date: string, title: string, body: string): Alert => ({
  title: `${title}: ${formatShortDate(date)}`,
  body,
  url: SitePath.VOLUNTEER,
  tag: AlertTag.crew(date),
})

/** To the crew of the race on `race.date`, as it is now. */
export const crewChangeAlert = (
  race: Pick<Race, 'date' | 'state' | 'postponedTo'>,
): Alert =>
  crewAlert(
    race.date,
    `Race ${RACE_CHANGE_TITLE[race.state]}`,
    changeBody(race),
  )

/** Who put a volunteer on a crew, or took them off, when they have no name. */
export const TRACK_STAFF = 'Track staff'

/**
 * To a volunteer a race lead or admin put on the race on `date`, or took
 * off it (`on`) (user, 2027-01-01: "Alert their phone"), naming who did.
 */
export const crewPlacedAlert = (
  date: string,
  who: string | null,
  on: boolean,
): Alert =>
  crewAlert(
    date,
    on ? 'On a race crew' : 'Off a race crew',
    on
      ? `${who ?? TRACK_STAFF} put you on this race's crew. Tap if you can't make it.`
      : `${who ?? TRACK_STAFF} took you off this race's crew. Tap to see your races.`,
  )

/** To the crew of a makeup that's dropped (its race moved or is back on). */
export const makeupOffAlert = (date: string): Alert =>
  crewAlert(
    date,
    `${MakeupWords.RACE} off`,
    "You're off its crew. Tap to see when the race is on now.",
  )
