import { useCallback, useEffect, useRef, useState } from 'react'
import { api, messageOf, type TrackReply } from './api'

/** A page left open on screen catches up within this long. */
const REFRESH_MS = 30 * 1000

/**
 * The track status and races, reloaded every 30 seconds while the page can be
 * seen, and whenever it comes back into view. A failed reload keeps what was
 * already showing.
 */
export function useTrack() {
  const [reply, setReply] = useState<TrackReply | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Counts loads and local changes: a load that started before the latest
  // change answers as of before it, so it's dropped.
  const version = useRef(0)

  useEffect(() => {
    let live = true
    const load = () => {
      const asked = ++version.current
      api.track().then(
        (next) => {
          if (!live || asked !== version.current) return
          setReply(next)
          setError(null)
        },
        (e) => {
          if (live && asked === version.current) setError(messageOf(e))
        },
      )
    }
    const onShow = () => {
      if (document.visibilityState === 'visible') load()
    }
    load()
    // Nothing while hidden: coming back into view loads at once.
    const timer = setInterval(onShow, REFRESH_MS)
    document.addEventListener('visibilitychange', onShow)
    return () => {
      live = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [])

  /** Shows a change the admin just saved, ahead of any load in flight. */
  const update = useCallback((change: (reply: TrackReply) => TrackReply) => {
    version.current++
    setReply((r) => r && change(r))
  }, [])

  return { reply, error, update }
}
