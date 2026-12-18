import { FRESH_PHOTO_HOURS } from '../../shared/cameras'
import { formatUpdated } from '../../shared/trackTime'

export const TrackPhotosWords = {
  SEE: 'Track photos',
  HEADING: 'Photos of the track',
  taken: (at: string, now: Date) => `Taken ${formatUpdated(at, now)}`,
  NONE: `No photo from the last ${FRESH_PHOTO_HOURS} hours. Check back later.`,
  LOOKING: 'Looking for the latest photos…',
  /** Fence alert clips (D47), for phones that get them. */
  CLIPS: 'Fence alert clips',
  CLIPS_ABOUT:
    'Motion the cameras recorded while the track was locked up, from the last 7 days.',
  clip: (camera: string, at: string, now: Date) =>
    `${camera} camera, ${formatUpdated(at, now)}`,
  PLAY: 'Play',
  CLIP: "The camera's clip",
} as const
