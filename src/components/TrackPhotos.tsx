import { useEffect, useRef, useState } from 'react'
import {
  cameraPhotoPath,
  isCameraNight,
  isFreshPhoto,
  type TrackPhoto,
} from '../../shared/cameras'
import { AlertTopic } from '../../shared/alerts'
import { isLaterClip, type FenceClip } from '../../shared/fence'
import { api } from '../api'
import {
  FENCE_CLIP_SHOWN_EVENT,
  fenceClipSeen,
  seeFenceClip,
} from '../fenceClipSeen'
import { topicsHere } from '../pushAlerts'
import { useNow } from '../useNow'
import { CameraIcon } from './icons'
import { TrackPhotosWords } from './trackPhotosWords'
import { FenceClipVideo } from './FenceClipVideo'
import { Sheet } from './Sheet'

const HOUR_MS = 3_600_000

/**
 * Track photos (user, 2026-12-17; PLAN D45): a camera in the header, on
 * every page (user, 2026-12-18), that opens a pane with the newest photo
 * from each camera the operator put on the site, so riders can see the
 * track for themselves. Always there, even with no photo to show (user,
 * 2026-12-18: "Never hide the camera button"): the pane then says why.
 */
export function TrackPhotos({ now: given }: { now?: Date } = {}) {
  const ticking = useNow()
  const now = given ?? ticking
  const [listed, setListed] = useState<TrackPhoto[]>([])
  const [isOpen, setOpen] = useState(false)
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
  // Fence alert clips (D47), for a phone that gets fence alerts; one plays
  // at a time, when tapped.
  const [clips, setClips] = useState<FenceClip[]>([])
  const [playing, setPlaying] = useState<string | null>(null)
  const autoOpened = useRef<string | null>(null)
  // Counts the times the app came back to the front: a tapped fence alert
  // can bring an open app forward without opening its clip (user,
  // 2026-12-22), so the clips are looked at again then.
  const [woke, setWoke] = useState(0)

  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible') setWoke((count) => count + 1)
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [])

  // A tapped alert showing the clip this pane opened by itself: the pane
  // gives way, so the clip isn't shown twice.
  useEffect(() => {
    const shown = (event: Event) => {
      if ((event as CustomEvent<string>).detail === autoOpened.current)
        setOpen(false)
    }
    window.addEventListener(FENCE_CLIP_SHOWN_EVENT, shown)
    return () => window.removeEventListener(FENCE_CLIP_SHOWN_EVENT, shown)
  }, [])

  // From the bottom, as the other panes, to drag down (user, 2026-12-18).
  const open = () => {
    setOpen(true)
    setOpened((count) => count + 1)
  }

  useEffect(() => {
    let live = true
    void topicsHere().then(async (topics) => {
      if (!live || !topics.includes(AlertTopic.FENCE)) return
      const got = await api.fenceClips().catch(() => null)
      if (!live || got === null) return
      setClips(got.clips)
      const newest = got.clips[0]?.id ?? '0'
      // A clip that came since this phone last looked opens by itself,
      // once; the first time, earlier clips stay in the list. A seen clip
      // newer than any listed came from a made-up link: it's set right.
      const seen = fenceClipSeen()
      seeFenceClip(newest, {
        exactly: seen !== null && isLaterClip(seen, newest),
      })
      if (
        seen === null ||
        !isLaterClip(newest, seen) ||
        autoOpened.current === newest
      )
        return
      // Remembered here too, where the phone can't keep it.
      autoOpened.current = newest
      setPlaying(newest)
      open()
    })
    return () => {
      live = false
    }
  }, [hour, opened, woke])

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

  // Gone once too old, even before the next look; the pane then says
  // there's none.
  const photos = listed.filter((photo) => isFreshPhoto(photo.takenAt, now))
  const night = isCameraNight(now)

  return (
    <>
      <button
        ref={button}
        type="button"
        className="header-round"
        aria-label={TrackPhotosWords.SEE}
        title={TrackPhotosWords.SEE}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={open}
      >
        <CameraIcon />
      </button>
      {isOpen && (
        <Sheet
          heading={TrackPhotosWords.HEADING}
          returnFocus={button}
          onClose={() => setOpen(false)}
        >
          {looked < opened ? (
            <p>{TrackPhotosWords.LOOKING}</p>
          ) : (
            <>
              {night && <p>{TrackPhotosWords.NIGHT}</p>}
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
              {photos.length === 0 && !night && <p>{TrackPhotosWords.NONE}</p>}
              {clips.length > 0 && (
                <section className="fence-clips">
                  <h3 className="fence-clips__heading">
                    {TrackPhotosWords.CLIPS}
                  </h3>
                  <p className="fence-clips__about">
                    {TrackPhotosWords.CLIPS_ABOUT}
                  </p>
                  <ul
                    className="fence-clips__list"
                    aria-label={TrackPhotosWords.CLIPS}
                  >
                    {clips.map((clip) => (
                      <li key={clip.id} className="fence-clips__clip">
                        <span>
                          {clip.isTest
                            ? TrackPhotosWords.testClip(
                                TrackPhotosWords.clip(
                                  clip.camera,
                                  clip.recordedAt,
                                  now,
                                ),
                              )
                            : TrackPhotosWords.clip(
                                clip.camera,
                                clip.recordedAt,
                                now,
                              )}
                        </span>
                        {playing === clip.id ? (
                          <FenceClipVideo
                            id={clip.id}
                            className="fence-clips__video"
                          />
                        ) : (
                          <button
                            type="button"
                            className="button button--quiet"
                            onClick={() => setPlaying(clip.id)}
                          >
                            {TrackPhotosWords.PLAY}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </>
          )}
        </Sheet>
      )}
    </>
  )
}
