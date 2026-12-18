import { FenceClipWords } from './fenceClipWords'
import { FRESH_PHOTO_HOURS } from '../../shared/cameras'
import { formatUpdated } from '../../shared/trackTime'

export const TrackPhotosWords = {
  SEE: 'Track photos',
  HEADING: 'Photos of the track',
  taken: (at: string, now: Date) => `Taken ${formatUpdated(at, now)}`,
  NONE: `No photo from the last ${FRESH_PHOTO_HOURS} hours. Check back later.`,
  LOOKING: 'Looking for the latest photos…',
  /** A fence clip's line: its camera, and when (D47). */
  clip: (camera: string, at: string, now: Date) =>
    `${camera} camera, ${formatUpdated(at, now)}`,
  ...FenceClipWords,
} as const
