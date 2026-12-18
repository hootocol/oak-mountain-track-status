import { fenceClipVideoPath } from '../../shared/fence'
import { FenceClipWords } from './fenceClipWords'

/** A fence alert's camera clip, playing at once, silent (D47). */
export function FenceClipVideo({
  id,
  className,
}: {
  id: number
  className: string
}) {
  return (
    <video
      className={className}
      aria-label={FenceClipWords.CLIP}
      src={fenceClipVideoPath(id)}
      controls
      playsInline
      muted
      autoPlay
      preload="metadata"
    />
  )
}
