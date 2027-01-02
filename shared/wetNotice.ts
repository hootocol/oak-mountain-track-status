import { TrackView, type StatusChange, type TrackViewState } from './track'
import { OpenChance, barelyDries, openChances } from './trackDrying'
import { addDays, formatClock } from './trackTime'
import type { RainDay, RainFell } from './weather'

/**
 * "May be wet" (user, 2027-01-02): the track is open, but rain measured
 * nearby since 7 PM, which no forecast may have seen, makes today read
 * likely closed or could go either way. Shown in place of the open word
 * until the operator says how the track is after the rain (a status set,
 * or "Leave it as it is today") or the day ends, since they may not see
 * it in time to lock the gate.
 */
export interface WetNotice {
  /** Inches measured in today's track day since the operator last said. */
  inches: number
  /** The track's hour (0 to 23) in which most of it began to fall. */
  fromHour: number
  /** Whether today will barely dry it. */
  barelyDries: boolean
}

const WORSE = {
  [OpenChance.LIKELY_OPEN]: 0,
  [OpenChance.UNSURE]: 1,
  [OpenChance.LIKELY_CLOSED]: 2,
} as const

/** The views a rider could come ride in: never closed, nor race day. */
const OPEN_VIEWS = new Set<string>([
  TrackView.OPEN,
  TrackView.PRACTICE,
  TrackView.NO_PRACTICE,
])

/** Whether the front page can say "May be wet" in `view`. */
export const showsWetNotice = (view: TrackViewState) =>
  OPEN_VIEWS.has(view.kind)

/** The stamp of the hour ending 7 PM: a track day's last, and the night before's. */
const TRACK_DAY_ENDS = 'T19:00'

/** Rain that began from 7 PM to before 5 AM fell last night. */
const NIGHT_UNTIL_HOUR = 5
const MORNING_UNTIL_HOUR = 12
const EVENING_FROM_HOUR = 19

const isNight = (hour: number) =>
  hour < NIGHT_UNTIL_HOUR || hour >= EVENING_FROM_HOUR

/**
 * When the operator last said how the track is: the status set, or "Leave
 * it as it is today" on the admin's weather card, the later; null before
 * either. Rain before it they've judged.
 */
export function operatorSaidAt(
  status: StatusChange | null,
  fineAt: string | null,
): string | null {
  const said = status?.changedAt ?? null
  if (said === null || fineAt === null) return said ?? fineAt
  return fineAt > said ? fineAt : said
}

/**
 * The notice for today, or null: none in a view riders can't ride, or
 * when the rain measured in today's track day, in hours that began when
 * or after the operator last said (`saidAt`, from `operatorSaidAt`;
 * an hour's rain is kept when it ends, so one begun before may hold rain
 * they judged), alone, doesn't make today read worse
 * than no rain today at all. Rain before they said they've judged; a page
 * left open past midnight has yesterday's. The forecast is left out of
 * both (review, 2027-01-02): it's the rain that fell riders are told of,
 * whatever else is forecast, and today's hours to 8 AM are only forecast
 * until they're measured.
 */
export function wetNotice(
  weather: { rainDays: readonly RainDay[]; rainFell?: RainFell | null },
  today: string,
  view: TrackViewState,
  saidAt: string | null,
): WetNotice | null {
  if (!showsWetNotice(view)) return null
  const from = `${addDays(today, -1)}${TRACK_DAY_ENDS}`
  const to = `${today}${TRACK_DAY_ENDS}`
  const hours = (weather.rainFell?.hours ?? []).filter(
    ({ at, began }) =>
      at > from && at <= to && (saidAt === null || began >= saidAt),
  )
  // The later of two with the most, so a second shower isn't hidden.
  const most = hours.reduce<(typeof hours)[number] | null>(
    (wettest, hour) =>
      wettest === null ||
      hour.inches > wettest.inches ||
      (hour.inches === wettest.inches && hour.at > wettest.at)
        ? hour
        : wettest,
    null,
  )
  const day = weather.rainDays.find((d) => d.date === today)
  if (most === null || !day) return null
  const inches =
    Math.round(hours.reduce((sum, hour) => sum + hour.inches, 0) * 100) / 100
  const chanceWith = (instead: RainDay) =>
    openChances(
      weather.rainDays.map((d) => (d === day ? instead : d)),
      today,
    ).find((c) => c.date === today)?.chance
  const dry = { ...day, rain: 0, nightRain: 0, fell: undefined, chance: 0 }
  const wet = chanceWith({ ...dry, rain: inches, fell: inches })
  const none = chanceWith(dry)
  if (wet === undefined || none === undefined || WORSE[wet] <= WORSE[none])
    return null
  const hour = Number(most.at.slice(11, 13))
  return {
    inches,
    fromHour: (hour + 23) % 24,
    barelyDries: barelyDries(day),
  }
}

/** To the tenth, never "0 in". */
const about = (inches: number) => Math.max(0.1, Math.round(inches * 10) / 10)

/** `6` as "6 am", as the site says times, without the minutes. */
const hourWords = (hour: number) =>
  formatClock(`${String(hour).padStart(2, '0')}:00`).replace(':00', '')

const fellWords = ({ inches, fromHour }: WetNotice) =>
  `About ${about(inches)} in fell near the track ${isNight(fromHour) ? 'overnight' : `around ${hourWords(fromHour)}`}`

export const WetNoticeWords = {
  WORD: 'May be wet',
  /** `label` is what the open view would say: "Open", "Practice tonight". */
  why: ({ fromHour }: WetNotice, label: string) =>
    `${label}, but it rained ${isNight(fromHour) ? 'last night' : fromHour < MORNING_UNTIL_HOUR ? 'this morning' : 'today'}.`,
  sub: (notice: WetNotice) =>
    `${fellWords(notice)}${notice.barelyDries ? ", and today won't dry it much" : ''}. It may not be worth the trip.`,
  /** How much fell and when, as a sentence. */
  fell: (notice: WetNotice) => `${fellWords(notice)}.`,
} as const
