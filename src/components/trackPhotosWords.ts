import { FRESH_PHOTO_HOURS } from '../../shared/cameras'
import { formatUpdated } from '../../shared/trackTime'

export const TrackPhotosWords = {
  SEE: 'See the track',
  HEADING: 'The track now',
  ABOUT: "The newest photo from each of the track's cameras, taken every hour.",
  taken: (at: string, now: Date) => `Taken ${formatUpdated(at, now)}`,
  NONE: `No photo from the last ${FRESH_PHOTO_HOURS} hours right now. Check back after the next hour.`,
  LOOKING: 'Looking for the newest photos…',
} as const
