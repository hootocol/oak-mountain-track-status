import { FENCE_CLIP_DAYS } from '../../shared/fence'

/** Words for fence alert clips, wherever riders see them (D47). */
export const FenceClipWords = {
  CLIP: "The camera's clip",
  CLIPS: 'Fence alert clips',
  CLIPS_ABOUT: `Motion the cameras recorded while the track was locked up, from the last ${FENCE_CLIP_DAYS} days.`,
  PLAY: 'Play',
} as const
