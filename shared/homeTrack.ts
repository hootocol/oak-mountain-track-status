/**
 * Where a volunteer's family rides and lives (user, 2027-01-02: "I need to
 * be able to discern who is real"): Oak Mountain and the four tracks
 * nearest it on USA BMX's list (Fountain City 66 miles, Cobb County 124,
 * Peachtree 125, Noonday 135, read Jan 2, 2027), then another or none, so a
 * family new to BMX isn't stuck. Staff see it beside the zip's miles.
 */
export const HomeTrack = {
  OAK_MOUNTAIN: 'oak-mountain',
  FOUNTAIN_CITY: 'fountain-city',
  COBB_COUNTY: 'cobb-county',
  PEACHTREE: 'peachtree',
  NOONDAY: 'noonday',
  OTHER: 'other',
} as const
export type HomeTrack = (typeof HomeTrack)[keyof typeof HomeTrack]

/** The tracks offered, in order: each one's name where it's picked and its short name for staff. */
export const HOME_TRACKS: readonly {
  value: HomeTrack
  name: string
  short: string
}[] = [
  {
    value: HomeTrack.OAK_MOUNTAIN,
    name: 'Oak Mountain BMX, Pelham',
    short: 'Oak Mountain BMX',
  },
  {
    value: HomeTrack.FOUNTAIN_CITY,
    name: 'Fountain City BMX, Prattville',
    short: 'Fountain City BMX',
  },
  {
    value: HomeTrack.COBB_COUNTY,
    name: 'Cobb County BMX, Powder Springs, GA',
    short: 'Cobb County BMX',
  },
  {
    value: HomeTrack.PEACHTREE,
    name: 'Peachtree BMX, Peachtree City, GA',
    short: 'Peachtree BMX',
  },
  {
    value: HomeTrack.NOONDAY,
    name: 'Noonday BMX, Marietta, GA',
    short: 'Noonday BMX',
  },
  {
    value: HomeTrack.OTHER,
    name: 'Another track, or none yet',
    short: 'Another track, or none yet',
  },
]

const BY_VALUE = new Map(HOME_TRACKS.map((track) => [track.value, track]))

export const isHomeTrack = (value: unknown): value is HomeTrack =>
  BY_VALUE.has(value as HomeTrack)

/** The track's short name, as staff see it. */
export const homeTrackName = (track: HomeTrack) => BY_VALUE.get(track)!.short

/** A zip's five digits (a ZIP+4's too), or null. */
export function readZip(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const zip = /^(\d{5})(?:-\d{4})?$/.exec(value.trim())
  return zip ? zip[1] : null
}

/** Miles from the track past which staff are told to call before approving. */
export const FAR_MILES = 100
