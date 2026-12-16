/**
 * Other tracks' races, from USA BMX's event list (the Find Events page on
 * usabmx.com), for Moto (user, 2026-12-13): "where can I race a multi-point
 * this weekend?" The list is what tracks keep up to date, so for big races
 * its dates win over the ones announced at the start of the year.
 */
import { TRACK_LOCATION } from './place'
import { addDays, formatTrackDate, isTrackDate } from './trackTime'

/** The list's own data, as the Find Events page reads it. */
const EVENT_LIST = 'https://www.usabmx.com/api/backend/events/event-list'

/** Races a page: the most USA BMX's list gives. */
export const EVENT_PAGE_SIZE = 5

/** The states read, nearest first: those within a day's drive of the track. */
export const EVENT_STATES = [
  'AL',
  'GA',
  'TN',
  'MS',
  'FL',
  'SC',
  'NC',
  'LA',
  'KY',
  'AR',
] as const

/** A page of one state's upcoming races. */
export const eventPageUrl = (state: string, page: number) =>
  `${EVENT_LIST}?filter_list=upcoming&event_state_code=${state}&page_number=${page}&page_limit=${EVENT_PAGE_SIZE}`

/** One race at another track. */
export interface BmxEvent {
  /** USA BMX's id for it. */
  id: number
  /** USA BMX's kind of race: Local Race, Earned Double, State Race, National... */
  kind: string
  /** The track's name for it, which often says the points ("TRIPLE POINTS"). */
  name: string
  from: string
  to: string
  track: string
  city: string | null
  state: string
  latitude: number | null
  longitude: number | null
  /** As the track wrote them: "2:00 PM", "approx 4:20PM". */
  signup: string | null
  racing: string | null
  fee: string | null
}

/** Not a race. */
const NOT_RACES = new Set(['BMX Registration Day'])

/** The nationals have no kind on the list, only their category. */
const NATIONAL = 'National'

const text = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null

const number = (value: unknown): number | null => {
  const n = typeof value === 'string' ? Number(value) : NaN
  return text(value) !== null && Number.isFinite(n) ? n : null
}

const day = (value: unknown): string | null => {
  const date = typeof value === 'string' ? value.slice(0, 10) : null
  return isTrackDate(date) ? date : null
}

function readEvent(raw: unknown): BmxEvent | null {
  if (typeof raw !== 'object' || raw === null) return null
  const e = raw as Record<string, unknown>
  const kind =
    text(e.series_race_type) ?? (e.category === 'NATIONAL' ? NATIONAL : null)
  const track = text(e.track_name) ?? text(e.temporary_track_name)
  const state =
    text(e.track_state_abbreviation) ?? text(e.temporary_track_state)
  const from = day(e.begins_on)
  const to = day(e.ends_on) ?? from
  if (
    typeof e.id !== 'number' ||
    kind === null ||
    NOT_RACES.has(kind) ||
    track === null ||
    state === null ||
    from === null ||
    to === null
  )
    return null
  const temporary = text(e.track_name) === null
  const latitude = number(
    temporary ? e.temporary_track_latitude : e.track_latitude,
  )
  const longitude = number(
    temporary ? e.temporary_track_longitude : e.track_longitude,
  )
  return {
    id: e.id,
    kind,
    name: text(e.name) ?? kind,
    from,
    to: to < from ? from : to,
    track,
    city: text(temporary ? e.temporary_track_city : e.track_city),
    state,
    latitude: latitude !== null && longitude !== null ? latitude : null,
    longitude: latitude !== null && longitude !== null ? longitude : null,
    signup: text(e.br_signup_start_time),
    racing: text(e.br_race_start_time),
    fee: text(e.br_entry_fee),
  }
}

/**
 * A page of the list: the races on it, how many items it had (races left out
 * included, to know when a state's pages are done) and the state's total.
 * Null when the list isn't the shape it was, so a change is noticed.
 */
export function parseEventPage(
  body: unknown,
): { total: number; items: number; events: BmxEvent[] } | null {
  const data = (body as { data?: unknown } | null)?.data as
    { items?: unknown; total_records?: unknown } | undefined
  if (
    !data ||
    !Array.isArray(data.items) ||
    typeof data.total_records !== 'number'
  )
    return null
  return {
    total: data.total_records,
    items: data.items.length,
    events: data.items.flatMap((raw) => readEvent(raw) ?? []),
  }
}

/** Double or triple points, a state race or a national (the list's own kinds). */
export const isMultiPoint = (kind: string) =>
  /double|triple|gold cup|state|national/i.test(kind)

/**
 * The Gold Cup Finals, by its kind, or by a name that says so and isn't a
 * qualifier's ("qualify for the Gold Cup Finals").
 */
export const isGoldCupFinals = (kind: string, name: string) =>
  /gold cup (final|champ)/i.test(kind) ||
  (/gold cup (final|champ)/i.test(name) && !/qualif/i.test(`${kind} ${name}`))

/**
 * A race's points, by the user's rules (2026-12-13): the list has no points
 * of its own, only what a track writes in a race's name ("TRIPLE POINTS"),
 * which settles a state qualifier's double or triple.
 */
/** The Gold Cup Finals' points: Friday is a double point pre-race (user, 2026-12-13). */
export const FINALS_POINTS =
  'a double point pre-race on Friday, then quadruple points Saturday and Sunday'

export function pointsWords(kind: string, name: string): string {
  if (isGoldCupFinals(kind, name)) return FINALS_POINTS
  if (/gold cup/i.test(kind)) return 'triple points'
  if (/state (final|championship)/i.test(kind)) return 'triple points'
  if (/state/i.test(kind)) {
    if (/trip/i.test(name)) return 'triple points'
    if (/doub/i.test(name)) return 'double points'
    return 'double or triple points'
  }
  if (/double/i.test(kind)) return 'double points'
  if (/national/i.test(kind)) return 'a national'
  return 'single point'
}

/** Words two names of one track may differ by. */
const FILLER =
  /\b(bmx|park|indoor|raceway|inc|supercross|track|the|of|and)\b|[^a-z0-9]/g

const core = (name: string) => name.toLowerCase().replace(FILLER, '')

/**
 * Whether two names are the same track, as the Gold Cup schedule and the
 * event list write them ("Rock Island Indoor", "Rock Island Indoor BMX").
 */
export function sameTrack(a: string, b: string): boolean {
  const [x, y] = [core(a), core(b)]
  return x !== '' && x === y
}

export interface Spot {
  latitude: number
  longitude: number
}

/** Miles in a straight line (great circle). */
export function milesApart(a: Spot, b: Spot): number {
  const rad = (degrees: number) => (degrees * Math.PI) / 180
  const dLat = rad(b.latitude - a.latitude)
  const dLon = rad(b.longitude - a.longitude)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(dLon / 2) ** 2
  return 2 * 3958.8 * Math.asin(Math.sqrt(h))
}

/** The races read, and the day the list was last read through. */
export interface OtherRaces {
  readOn: string
  events: readonly BmxEvent[]
}

/** Single point races are given this many days ahead; multi-point, all. */
export const SINGLE_POINT_DAYS = 21

const withYear = (date: string) =>
  `${formatTrackDate(date)}, ${date.slice(0, 4)}`

const milesFromTrack = (event: BmxEvent) =>
  event.latitude === null || event.longitude === null
    ? null
    : Math.round(
        milesApart(TRACK_LOCATION, {
          latitude: event.latitude,
          longitude: event.longitude,
        }),
      )

function otherRaceLine(event: BmxEvent): string {
  const miles = milesFromTrack(event)
  const when =
    event.to === event.from
      ? withYear(event.from)
      : `${withYear(event.from)} to ${withYear(event.to)}`
  const what = `${event.kind}, ${pointsWords(event.kind, event.name)}${
    event.name !== event.kind ? ` (${event.name})` : ''
  }`
  const where = [
    event.track,
    ...(event.city ? [event.city] : []),
    event.state,
    ...(miles === null ? [] : [`${miles} miles in a straight line`]),
  ].join(', ')
  const times = [
    ...(event.signup ? [`sign-up ${event.signup}`] : []),
    ...(event.racing ? [`racing ${event.racing}`] : []),
  ].join(', ')
  return [
    `- ${when}: ${what}: ${where}`,
    ...(times ? [times] : []),
    ...(event.fee ? [`entry ${event.fee}`] : []),
  ].join('; ')
}

const isOakMountain = (event: BmxEvent) => /oak mountain/i.test(event.track)

/**
 * The other tracks' races for Moto: every multi-point race still to come, and
 * the single point races of the next 3 weeks, in date order, nearest first on
 * a day.
 */
export function otherRaceLines(
  races: OtherRaces | null,
  today: string,
): string[] {
  if (races === null)
    return [
      "Other tracks' races: USA BMX's event list hasn't been read yet. For races at other tracks, point to the Find Events page on usabmx.com.",
    ]
  const lastSingle = addDays(today, SINGLE_POINT_DAYS - 1)
  const shown = races.events
    .filter(
      (event) =>
        !isOakMountain(event) &&
        event.to >= today &&
        (isMultiPoint(event.kind) || event.from <= lastSingle),
    )
    .map((event) => ({ event, miles: milesFromTrack(event) ?? Infinity }))
    .sort(
      (a, b) =>
        a.event.from.localeCompare(b.event.from) ||
        a.miles - b.miles ||
        a.event.id - b.event.id,
    )
  return [
    `Other tracks' races, from USA BMX's event list (usabmx.com), read ${withYear(races.readOn)}, for ${EVENT_STATES.join(', ')}: every multi-point race still to come, and the single point races of the next 3 weeks. Oak Mountain's own races are above, from the track's schedule. Single point races after ${withYear(lastSingle)} aren't in this list: for those, point to the Find Events page on usabmx.com, and never say there are none. Miles are from Oak Mountain in a straight line; by road is farther. Tracks change plans: tell riders to check the track's page or usabmx.com before they go.`,
    ...(shown.length
      ? shown.map(({ event }) => otherRaceLine(event))
      : ['- None on the list.']),
  ]
}
