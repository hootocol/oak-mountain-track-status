import { useCallback, useEffect, useRef, useState } from 'react'
import { trackDate } from '../shared/trackTime'
import { api, messageOf, type TrackReply } from './api'

/** A page left open on screen catches up within this long. */
const REFRESH_MS = 30 * 1000

/** Where a rider's phone keeps the last status it saw (user, 2026-12-13). */
export const LAST_TRACK_KEY = 'track-last'

interface LastSeen {
  checkedAt: string
  reply: TrackReply
}

/** The last status this phone saw, if it saw one today at the track. */
function lastSeenToday(): LastSeen | null {
  try {
    const kept = JSON.parse(
      localStorage.getItem(LAST_TRACK_KEY) ?? 'null',
    ) as LastSeen | null
    return kept && trackDate(new Date(kept.checkedAt)) === trackDate(new Date())
      ? kept
      : null
  } catch {
    return null
  }
}

function keep(seen: LastSeen) {
  try {
    localStorage.setItem(LAST_TRACK_KEY, JSON.stringify(seen))
  } catch {
    // A phone that can't store it just goes without.
  }
}

/**
 * The track status and races, reloaded every 30 seconds while the page can be
 * seen, and whenever it comes back into view. A failed reload keeps what was
 * already showing; `checkedAt` says when that was loaded. With `remember`
 * (riders' pages, never the admin's), the phone keeps the last status it saw,
 * and shows it, with when, when the site can't be reached later that day
 * (user, 2026-12-13).
 */
export function useTrack({ remember = false }: { remember?: boolean } = {}) {
  const [reply, setReply] = useState<TrackReply | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [checkedAt, setCheckedAt] = useState<string | null>(null)
  // Counts loads and local changes: a load that started before the latest
  // change answers as of before it, so it's dropped.
  const version = useRef(0)

  // The latest load, so riders can ask for one (user, 2026-12-13).
  const loadNow = useRef<() => Promise<void>>(async () => {})

  useEffect(() => {
    let live = true
    const load = () => {
      const asked = ++version.current
      return api.track().then(
        (next) => {
          if (!live || asked !== version.current) return
          const seen = { checkedAt: new Date().toISOString(), reply: next }
          setReply(next)
          setCheckedAt(seen.checkedAt)
          setError(null)
          if (remember) keep(seen)
        },
        (e) => {
          if (!live || asked !== version.current) return
          setError(messageOf(e))
          // Nothing showing yet: the last status seen today, if any.
          const kept = remember ? lastSeenToday() : null
          if (kept) {
            setReply((showing) => showing ?? kept.reply)
            setCheckedAt((at) => at ?? kept.checkedAt)
          }
        },
      )
    }
    loadNow.current = load
    const onShow = () => {
      if (document.visibilityState === 'visible') void load()
    }
    void load()
    // Nothing while hidden: coming back into view loads at once.
    const timer = setInterval(onShow, REFRESH_MS)
    document.addEventListener('visibilitychange', onShow)
    return () => {
      live = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [remember])

  /** Shows a change the admin just saved, ahead of any load in flight. */
  const update = useCallback((change: (reply: TrackReply) => TrackReply) => {
    version.current++
    setReply((r) => r && change(r))
  }, [])

  /** Loads at once, as when a rider taps "Try again"; never fails. */
  const retry = useCallback(() => loadNow.current(), [])

  return { reply, error, update, checkedAt, retry }
}
