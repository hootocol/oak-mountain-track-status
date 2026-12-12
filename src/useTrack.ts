import { useCallback, useEffect, useRef, useState } from 'react'
import { api, messageOf, type TrackReply } from './api'

/** A phone left on the page catches up within this long. */
const REFRESH_MS = 5 * 60 * 1000

/**
 * The track status and races, reloaded every few minutes and whenever the page
 * comes back into view. A failed reload keeps what was already showing.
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
    load()
    const timer = setInterval(load, REFRESH_MS)
    const onShow = () => {
      if (document.visibilityState === 'visible') load()
    }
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
