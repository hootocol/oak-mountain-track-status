/**
 * The tracks and races within a drive of any town, for Moto (user,
 * 2026-12-16): Moto guessed which tracks were within 5 hours of Nashville and
 * left out ones well inside it, so the site works it out. Moto gives the
 * town and where it is; every track's spot is on the site's list of USA BMX
 * tracks, and the drives are rough, from the straight line.
 */
import { NATIONALS_2027 } from './bmxTracks'
import { GOLD_CUP_2027 } from './goldCup'
import { TRACK_NAME } from './place'
import { RacePoints, pointsPhrase, raceName, raceOff } from './races'
import type { Race } from './track'
import { addDays, formatTrackDate, isTrackDate } from './trackTime'
import { US_TRACKS, type UsTrack } from './usTracks'
import {
  EVENT_STATES,
  isGoldCupFinals,
  isMultiPoint,
  milesApart,
  pointsWords,
  sameTrack,
  type BmxEvent,
  type OtherRaces,
  type Spot,
} from './usaBmxEvents'

/**
 * Roads run about this much farther than the straight line, at about
 * ROAD_MPH: checked against real drives from Pelham to Nashville (3 hours),
 * Atlanta (2) and Louisville (5½).
 */
export const ROAD_FACTOR = 1.15
export const ROAD_MPH = 65

/**
 * The longest drive asked about: a day's drive. Past it the answer is most of
 * the country's tracks, too long for Moto to read in time.
 */
export const MAX_HOURS = 8

/** Dates looked at when none are given, from today. */
export const AHEAD_DAYS = 30

/** Over a longer span, only multi-point races, or the answer runs too long. */
export const LONG_SPAN_DAYS = 45

/** The longest span asked about. */
const MOST_DAYS = 366

/** An event-list race this close to a track is that track's. */
const SAME_PLACE_MILES = 3

/** A rough drive: road miles, and hours. */
export function roughDrive(from: Spot, to: Spot) {
  const miles = milesApart(from, to) * ROAD_FACTOR
  return { miles, hours: miles / ROAD_MPH }
}

/** What Moto asks: a town, where it is, the longest drive and the dates. */
export interface Near extends Spot {
  place: string
  hours: number
  from: string
  to: string
}

/** What Moto asked for, or what's wrong with it, in words for Moto. */
export function nearFrom(input: unknown, today: string): Near | string {
  const { place, latitude, longitude, hours, from, to } = (input ??
    {}) as Record<string, unknown>
  if (typeof place !== 'string' || place.trim() === '')
    return 'Give place: the town the drive is from.'
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  )
    return "Give the town's latitude and longitude, in degrees."
  if (typeof hours !== 'number' || !(hours > 0) || hours > MAX_HOURS)
    return `Give hours: the longest drive, more than 0 and at most ${MAX_HOURS}.`
  const wrongDates = `Give from and to as dates, YYYY-MM-DD, from no later than to, ending no earlier than today (${today}), starting within the coming year, and at most a year apart.`
  const first = from ?? today
  if (!isTrackDate(first)) return wrongDates
  const last = to ?? addDays(first, AHEAD_DAYS)
  if (
    !isTrackDate(last) ||
    last < first ||
    last < today ||
    first > addDays(today, MOST_DAYS) ||
    addDays(first, MOST_DAYS) < last
  )
    return wrongDates
  return {
    place: place.trim(),
    latitude,
    longitude,
    hours,
    from: first,
    to: last,
  }
}

const overlaps = (near: Near, from: string, to: string) =>
  from <= near.to && to >= near.from

interface Place {
  name: string
  city: string
  state: string
  spot: Spot
  miles: number
  hours: number
}

/** A race at a track: what it is, and when. */
interface Dated {
  from: string
  to: string
  what: string
}

const roughHours = (hours: number) =>
  hours < 0.75 ? 'under an hour' : `about ${Math.round(hours * 2) / 2} hours`

/** Every track within the drive, nearest first. */
function placesWithin(near: Near, tracks: readonly UsTrack[]): Place[] {
  return tracks
    .flatMap(([state, city, name, latitude, longitude]) => {
      if (latitude === null || longitude === null) return []
      const spot = { latitude, longitude }
      const drive = roughDrive(near, spot)
      return drive.hours <= near.hours
        ? [{ name, city, state, spot, ...drive }]
        : []
    })
    .sort((a, b) => a.hours - b.hours || a.name.localeCompare(b.name))
}

/**
 * The track an event-list race is at: its own name first, then a name alike
 * ("Rock Island Indoor BMX"), then the track nearest where it is. A race at a
 * track the site's list hasn't got, but within the drive, is its own place,
 * when it's adding a race there.
 */
function placeOf(
  event: BmxEvent,
  places: Place[],
  near: Near,
  adding: boolean,
): Place | null {
  const inState = places.filter((place) => place.state === event.state)
  const named =
    inState.find(
      (place) => place.name.toLowerCase() === event.track.toLowerCase(),
    ) ?? inState.find((place) => sameTrack(place.name, event.track))
  if (named) return named
  if (event.latitude === null || event.longitude === null) return null
  const at = { latitude: event.latitude, longitude: event.longitude }
  const nearest = places
    .map((place) => ({ place, miles: milesApart(place.spot, at) }))
    .filter(({ miles }) => miles <= SAME_PLACE_MILES)
    .sort((a, b) => a.miles - b.miles)[0]
  if (nearest) return nearest.place
  const drive = roughDrive(near, at)
  if (!adding || drive.hours > near.hours) return null
  const own = {
    name: event.track,
    city: event.city ?? '',
    state: event.state,
    spot: at,
    ...drive,
  }
  places.push(own)
  return own
}

/** A Gold Cup qualifier: the Finals at a track don't stand for its qualifier. */
const isQualifier = (event: BmxEvent) =>
  /gold cup/i.test(`${event.kind} ${event.name}`) &&
  !isGoldCupFinals(event.kind, event.name)

/**
 * The tracks within the drive, nearest first, each with its races in the
 * dates, a line for each kind of race; then the nationals within it.
 */
export function racesNear(
  near: Near,
  known: {
    races: readonly Race[]
    otherRaces: OtherRaces | null
    /** USA BMX's tracks as last read; the list kept in the code if not given. */
    tracks?: readonly UsTrack[]
  },
): string {
  const places = placesWithin(near, known.tracks ?? US_TRACKS)
  const oneYear = near.from.slice(0, 4) === near.to.slice(0, 4)
  const day = (date: string) =>
    oneYear
      ? formatTrackDate(date)
      : `${formatTrackDate(date)}, ${date.slice(0, 4)}`
  const span = (from: string, to: string) =>
    from === to ? day(from) : `${day(from)} to ${day(to)}`
  const range = `${formatTrackDate(near.from)}, ${near.from.slice(0, 4)} to ${formatTrackDate(near.to)}, ${near.to.slice(0, 4)}`
  if (places.length === 0)
    return `No USA BMX track is within about ${near.hours} hours' drive of ${near.place}.`
  // Over a long span, multi-point races only.
  const long = addDays(near.from, LONG_SPAN_DAYS) < near.to
  const races = new Map<Place, Dated[]>()
  const add = (place: Place, race: Dated) =>
    races.set(place, [...(races.get(place) ?? []), race])
  const ours = places.find((place) => place.name === TRACK_NAME)
  if (ours)
    for (const race of known.races)
      if (
        raceOff(race) === null &&
        overlaps(near, race.date, race.date) &&
        (!long || race.points > RacePoints.SINGLE)
      )
        add(ours, {
          from: race.date,
          to: race.date,
          what: `${raceName(race) ?? 'Local race'}, ${pointsPhrase(race.points).toLowerCase()}`,
        })
  const withGoldCup = new Set<Place>()
  for (const event of known.otherRaces?.events ?? []) {
    const inDates = overlaps(near, event.from, event.to)
    const listed = inDates && (!long || isMultiPoint(event.kind))
    if (!listed && !isQualifier(event)) continue
    const place = placeOf(event, places, near, listed)
    // Oak Mountain's own come from its schedule.
    if (!place || place === ours) continue
    if (isQualifier(event)) withGoldCup.add(place)
    if (listed)
      add(place, {
        from: event.from,
        to: event.to,
        what: `${event.kind}, ${pointsWords(event.kind, event.name)}${
          event.name !== event.kind ? ` (${event.name})` : ''
        }`,
      })
  }
  // A Gold Cup qualifier the event list hasn't got yet, on its announced day.
  for (const { region, qualifiers } of GOLD_CUP_2027)
    for (const [state, date, track] of qualifiers) {
      if (date === null || !overlaps(near, date, date)) continue
      const place = places.find(
        (each) => each.state === state && sameTrack(each.name, track),
      )
      if (!place || place === ours || withGoldCup.has(place)) continue
      add(place, {
        from: date,
        to: date,
        what: `${region} Gold Cup qualifier, triple points (the announced date)`,
      })
    }
  const unread = (state: string) =>
    !(EVENT_STATES as readonly string[]).includes(state)
  const lastPosted = known.races
    .map((race) => race.date)
    .sort()
    .at(-1)
  const placeLines = (place: Place) => {
    const at = (races.get(place) ?? []).sort(
      (a, b) => a.from.localeCompare(b.from) || a.what.localeCompare(b.what),
    )
    const byKind = new Map<string, string[]>()
    for (const race of at)
      byKind.set(race.what, [
        ...(byKind.get(race.what) ?? []),
        span(race.from, race.to),
      ])
    const notes =
      place === ours
        ? lastPosted && lastPosted < near.to
          ? [`its schedule is posted through ${formatTrackDate(lastPosted)}`]
          : []
        : known.otherRaces === null
          ? ["its races aren't known here"]
          : unread(place.state)
            ? ["its races aren't on this site's lists"]
            : []
    if (at.length === 0 && notes.length === 0)
      notes.push(
        long
          ? 'no multi-point races posted in those dates'
          : 'nothing posted on the lists in those dates',
      )
    return [
      `- ${place.name}, ${place.city}, ${place.state}: about ${Math.round(place.miles)} miles, ${roughHours(place.hours)}${
        notes.length ? `; ${notes.join('; ')}` : ''
      }.`,
      ...[...byKind].map(([what, dates]) => `  ${what}: ${dates.join('; ')}`),
    ]
  }
  const lines = [
    `Tracks within about ${near.hours} hours' drive of ${near.place}, nearest first, with their races from ${range} on this site's lists${
      long
        ? `: multi-point races only, as that's more than ${LONG_SPAN_DAYS} days (ask for fewer days for single point races)`
        : ''
    }. Drives are rough: from the straight line, on roads about ${Math.round((ROAD_FACTOR - 1) * 100)}% longer, at about ${ROAD_MPH} mph.`,
    ...places
      .sort((a, b) => a.hours - b.hours || a.name.localeCompare(b.name))
      .flatMap(placeLines),
  ]
  const nationals = NATIONALS_2027.filter(
    (national) =>
      overlaps(near, national.from, national.to) &&
      roughDrive(near, national).hours <= near.hours,
  )
  if (nationals.length)
    lines.push(
      `Nationals within the drive in those dates:`,
      ...nationals.map(
        (national) =>
          `- ${span(national.from, national.to)}: ${national.name}, ${national.track}, ${national.where}: ${roughHours(roughDrive(near, national).hours)}.`,
      ),
    )
  if (known.otherRaces === null)
    lines.push(
      "USA BMX's event list hasn't been read yet, so other tracks' races aren't here: point to the Find Events page on usabmx.com, and never say they have none.",
    )
  else if (places.some((place) => place !== ours && unread(place.state)))
    lines.push(
      "For tracks whose races aren't on this site's lists, point to the Find Events page on usabmx.com, and never say they have none.",
    )
  return lines.join('\n')
}
