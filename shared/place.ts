/** Where the weather is for (D7): the track, in Oak Mountain State Park. */
export const TRACK_LOCATION = { latitude: 33.350202, longitude: -86.726911 }

/**
 * The track as Google Maps knows it, for the map and directions (D8). By name:
 * the park's pump track is nearby, and a bare point can land on it.
 */
export const TRACK_PLACE = 'Oak Mountain BMX Track, Pelham, AL'

/** The track's name, as riders know it. */
export const TRACK_NAME = 'Oak Mountain BMX'

/** Who runs the site and where, as the footer and the privacy page say it. */
export const TRACK_ADDRESS = `${TRACK_NAME}, Oak Mountain State Park, Pelham, Alabama`

/** The site's own domain (D17): calendar events are named after it, whichever address served them. */
export const SITE_DOMAIN = 'bmxtrackstatus.com'
/** Who's asking, when the site fetches from another site. */
export const SITE_USER_AGENT = `${SITE_DOMAIN} (${TRACK_NAME})`

/** Where the track is, and when riders can ride it (D8). */
export const TRACK_WHERE =
  "The track is inside Oak Mountain State Park in Pelham. It's open whenever the park is, unless we've closed it."

/** The way in from I-65 (D8), for the Finding the track page and rider questions. */
export const DIRECTION_STEPS = [
  'Take the Highway 119 exit and follow the signs to Oak Mountain State Park.',
  'Inside the park, turn onto Tranquility Road, about 4.8 miles from the main gate.',
  'Follow Tranquility Road around to the track.',
] as const
