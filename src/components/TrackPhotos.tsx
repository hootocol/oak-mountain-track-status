import { useEffect, useRef, useState, type MouseEvent } from 'react'
import {
  cameraPhotoPath,
  isFreshPhoto,
  type TrackPhoto,
} from '../../shared/cameras'
import { api } from '../api'
import { useNow } from '../useNow'
import { CameraIcon } from './icons'
import { TrackPhotosWords } from './trackPhotosWords'
import { Sheet, type RevealFrom } from './Sheet'

const HOUR_MS = 3_600_000

/**
 * Track photos (user, 2026-12-17; PLAN D45): a camera in the header, on
 * every page (user, 2026-12-18), that opens a pane with the newest photo
 * from each camera the operator put on the site, so riders can see the
 * track for themselves. With no new photo, there's no camera.
 */
export function TrackPhotos({ now: given }: { now?: Date } = {}) {
  const ticking = useNow()
  const now = given ?? ticking
  const [listed, setListed] = useState<TrackPhoto[]>([])
  const [revealFrom, setRevealFrom] = useState<RevealFrom | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  // Looked for again each hour, for a page left open: the cameras' new
  // photos come once an hour.
  const hour = Math.floor(now.getTime() / HOUR_MS)
  // And each time the pane opens: a photo read since the last look has a
  // new address, and the old one is no longer served.
  const [opened, setOpened] = useState(0)
  // The opening the last finished look was for: until it catches up, the
  // pane waits rather than asking for photos at their old addresses.
  const [looked, setLooked] = useState(0)

  useEffect(() => {
    let live = true
    const done = () => live && setLooked(opened)
    api
      .trackPhotos()
      .then(
        (got) => live && setListed(got.photos),
        // A failed look keeps what was there (still dropped as it ages):
        // with none, there's no button, and the status never waits on it.
        () => {},
      )
      .finally(done)
    return () => {
      live = false
    }
  }, [hour, opened])

  // Gone once too old, even before the next look; an open pane stays open
  // until closed, saying there's none.
  const photos = listed.filter((photo) => isFreshPhoto(photo.takenAt, now))
  if (photos.length === 0 && revealFrom === null) return null

  const open = (event: MouseEvent<HTMLButtonElement>) => {
    const at = event.currentTarget.getBoundingClientRect()
    setRevealFrom({ x: at.left + at.width / 2, y: at.top + at.height / 2 })
    setOpened((count) => count + 1)
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        className="header-round"
        aria-label={TrackPhotosWords.SEE}
        title={TrackPhotosWords.SEE}
        aria-haspopup="dialog"
        aria-expanded={revealFrom !== null}
        onClick={open}
      >
        <CameraIcon />
      </button>
      {revealFrom && (
        <Sheet
          heading={TrackPhotosWords.HEADING}
          revealFrom={revealFrom}
          returnFocus={button}
          onClose={() => setRevealFrom(null)}
        >
          {looked < opened ? (
            <p>{TrackPhotosWords.LOOKING}</p>
          ) : (
            <>
              <div className="track-photos">
                {photos.map((photo) => (
                  <figure key={photo.id} className="track-photos__photo">
                    <img
                      src={cameraPhotoPath(photo.id, photo.takenAt)}
                      alt={`The track from the ${photo.name} camera`}
                    />
                    <figcaption>
                      <strong>{photo.name}</strong>
                      <span>{TrackPhotosWords.taken(photo.takenAt, now)}</span>
                    </figcaption>
                  </figure>
                ))}
              </div>
              {photos.length === 0 && <p>{TrackPhotosWords.NONE}</p>}
            </>
          )}
        </Sheet>
      )}
    </>
  )
}
