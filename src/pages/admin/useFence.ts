import { useEffect, useSyncExternalStore } from 'react'
import type { AdminFence } from '../../../shared/fence'
import { api } from '../../api'

/**
 * Fence alerts as the server last said (D47), shared by the strip on every
 * tab and the controls, so a change in one shows in the other at once.
 * Asked again each minute while shown: a pause or the nightly span can end
 * with nobody touching anything.
 */
const ASK_EVERY_MS = 60_000

let fence: AdminFence | null = null
/** Counts what's set, so a read that started before a change can't undo it. */
let version = 0
let watchers = 0
let timer: ReturnType<typeof setInterval> | null = null
const listeners = new Set<() => void>()

/** What the server sent back after a change, or a fresh read. */
export function setFence(next: AdminFence) {
  version += 1
  fence = next
  for (const listener of listeners) listener()
}

/** Reads it again; a failed read keeps what was shown. */
export async function refreshFence() {
  const asked = version
  try {
    const read = await api.fence()
    if (version === asked) setFence(read)
  } catch {
    // The next minute tries again.
  }
}

/** For tests: forgets everything between them. */
export function resetFence() {
  fence = null
  version = 0
  watchers = 0
  if (timer) clearInterval(timer)
  timer = null
  listeners.clear()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Fence alerts now, read while any part of the page shows them. */
export function useFence(): AdminFence | null {
  useEffect(() => {
    watchers += 1
    if (watchers === 1) {
      void refreshFence()
      timer = setInterval(() => void refreshFence(), ASK_EVERY_MS)
    }
    return () => {
      watchers -= 1
      if (watchers === 0 && timer) {
        clearInterval(timer)
        timer = null
      }
    }
  }, [])
  return useSyncExternalStore(subscribe, () => fence)
}
