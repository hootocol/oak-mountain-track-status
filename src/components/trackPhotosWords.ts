import { FRESH_PHOTO_HOURS } from '../../shared/cameras'
import { formatUpdated } from '../../shared/trackTime'

export const TrackPhotosWords = {
  SEE: 'Track photos',
  HEADING: 'Photos of the track',
  taken: (at: string, now: Date) => `Taken ${formatUpdated(at, now)}`,
  NONE: `No photo from the last ${FRESH_PHOTO_HOURS} hours. Check back later.`,
  LOOKING: 'Looking for the latest photos…',
} as const
