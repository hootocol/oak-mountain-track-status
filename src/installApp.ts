import { useSyncExternalStore } from 'react'

/**
 * Chrome's own "Add to Home screen" prompt, for the volunteer page's step 3
 * on Android (user, 2027-01-01: "Both phones"). Chrome offers it once, when
 * it judges the site can be installed; the page may show it only from a tap.
 * An iPhone has no such prompt, so it gets the steps (GetTheApp).
 */
interface InstallOffer extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let offer: InstallOffer | null = null
const watchers = new Set<() => void>()
const tell = () => watchers.forEach((watcher) => watcher())

/**
 * Keeps Chrome's offer for later, from the page's start: it comes once, early.
 * Chrome's own way of offering it is left alone, so riders see it as before.
 */
export function listenForInstall(target: Window = window): () => void {
  const onOffer = (event: Event) => {
    offer = event as InstallOffer
    tell()
  }
  const onInstalled = () => {
    offer = null
    tell()
  }
  target.addEventListener('beforeinstallprompt', onOffer)
  target.addEventListener('appinstalled', onInstalled)
  return () => {
    target.removeEventListener('beforeinstallprompt', onOffer)
    target.removeEventListener('appinstalled', onInstalled)
    offer = null
    tell()
  }
}

export const canInstall = () => offer !== null

/**
 * Shows Chrome's prompt, straight from a tap: whether they added the app. A
 * prompt shows once, so the offer goes with it; one Chrome won't show counts
 * as not added.
 */
export async function installApp(): Promise<boolean> {
  const shown = offer
  if (shown === null) return false
  offer = null
  tell()
  try {
    await shown.prompt()
    return (await shown.userChoice).outcome === 'accepted'
  } catch {
    return false
  }
}

const watch = (watcher: () => void) => {
  watchers.add(watcher)
  return () => {
    watchers.delete(watcher)
  }
}

/** Whether Chrome would install the site now, kept up to date. */
export const useCanInstall = () =>
  useSyncExternalStore(watch, canInstall, () => false)
