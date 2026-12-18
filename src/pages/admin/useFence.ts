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
/** Counts changes saved here, so a read started before one can't undo it. */
let changes = 0
/** Numbers each read, and the newest shown: an older one answering late is dropped. */
let reads = 0
let shownRead = 0
let watchers = 0
let timer: ReturnType<typeof setInterval> | null = null
const listeners = new Set<() => void>()

function show(next: AdminFence | null) {
  fence = next
  for (const listener of listeners) listener()
}

/** What the server sent back after a change saved here. */
export function setFence(next: AdminFence) {
  changes += 1
  show(next)
}

/** Reads it again; a failed read keeps what was shown. */
export async function refreshFence() {
  const asked = changes
  const read = ++reads
  try {
    const got = await api.fence()
    if (changes !== asked || read < shownRead) return
    shownRead = read
    show(got)
  } catch {
    // The next minute tries again.
  }
}

/** For tests: forgets everything between them. */
export function resetFence() {
  fence = null
  // Not back to 0: a read still on its way from before is then dropped.
  changes += 1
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
