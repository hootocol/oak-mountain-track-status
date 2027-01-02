import { TRACK_LOCATION } from '../shared/place'
import { milesApart, type Spot } from '../shared/usaBmxEvents'
import { ZIP_POINTS, ZIP_RECORD } from './zipPoints.data'

/**
 * A zip code's centre point, from the Census Bureau's list kept on the site
 * (user, 2027-01-02: no one's zip goes to an outside service); null for
 * one not on it, as a post office box's may not be.
 */
export function zipPoint(zip: string): Spot | null {
  // Halving over the fixed-width records, in zip order: anything but a
  // listed zip matches none of them.
  let low = 0
  let high = ZIP_POINTS.length / ZIP_RECORD - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    const at = middle * ZIP_RECORD
    const found = ZIP_POINTS.slice(at, at + 5)
    if (found === zip) {
      return {
        latitude: Number(ZIP_POINTS.slice(at + 5, at + 11)) / 1000,
        longitude: Number(ZIP_POINTS.slice(at + 11, at + ZIP_RECORD)) / 1000,
      }
    }
    if (found < zip) low = middle + 1
    else high = middle - 1
  }
  return null
}

/** Miles from the track to a zip's centre, rounded; null for one not known. */
export function milesFromTrack(zip: string): number | null {
  const point = zipPoint(zip)
  return point && Math.round(milesApart(TRACK_LOCATION, point))
}
