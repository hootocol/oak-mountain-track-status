import { FenceClipWords } from './fenceClipWords'
import { FRESH_PHOTO_HOURS, PHOTO_ASK_FROM } from '../../shared/cameras'
import { formatClock, formatUpdated } from '../../shared/trackTime'

export const TrackPhotosWords = {
  SEE: 'Track photos',
  HEADING: 'Photos of the track',
  taken: (at: string, now: Date) => `Taken ${formatUpdated(at, now)}`,
  NONE: `No photo from the last ${FRESH_PHOTO_HOURS} hours. Check back later.`,
  LOOKING: 'Looking for the latest photos…',
  /** At night, with the evening's last photos (user, 2026-12-18). */
  NIGHT: `The cameras rest overnight. New photos come after ${formatClock(PHOTO_ASK_FROM)}.`,
  /** A fence clip's line: its camera, and when (D47). */
  clip: (camera: string, at: string, now: Date) =>
    `${camera} camera, ${formatUpdated(at, now)}`,
  /** The test alert's clip, listed too (user, 2026-12-19). */
  testClip: (line: string) => `Test alert: ${line}`,
  ...FenceClipWords,
} as const
