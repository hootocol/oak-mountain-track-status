import { Method } from '../shared/http'
import { HERE_EVERY_MS, STILL_HERE_PATH, VISIT_PATH } from '../shared/visits'
import { cameFromUpdate } from './appUpdate'
import { isAdminPath } from './navigation'
import { visitorId } from './visitorId'

/**
 * Tells the site a page was loaded, for the visitor counts (D26). The
 * operator's own admin pages aren't counted. Fire and forget: the page never
 * waits on it, and a failure is nobody's problem.
 */
export function countVisit(path: string) {
  // Admin pages, and browsers run by a script.
  if (isAdminPath(path) || navigator.webdriver) return
  // A page reloading itself into a new version is no new visit, but its
  // reader is still on the site.
  if (cameFromUpdate()) return stayHere()
  // A page the browser loaded ahead of time counts only once it's shown.
  if ((document as { prerendering?: boolean }).prerendering) {
    document.addEventListener('prerenderingchange', () => report(), {
      once: true,
    })
    return
  }
  report()
}

function report() {
  beacon(VISIT_PATH)
  stayHere(false)
}

/** Counted as on the site right now while the page stays open. */
function stayHere(sayNow = true) {
  if (sayNow) beacon(STILL_HERE_PATH)
  whileShown(() => beacon(STILL_HERE_PATH))
}

function beacon(path: string) {
  const body = visitorId()
  if (navigator.sendBeacon?.(path, body)) return
  fetch(path, { method: Method.POST, keepalive: true, body }).catch(() => {})
}

/**
 * Does `say` every HERE_EVERY_MS while the page is showing, and at once when
 * it's shown again; never while it's hidden. Returns a stop. For saying the
 * page is still open, and keeping the counts of who's here fresh (D26; user,
 * 2026-12-14: who's on the site "right now").
 */
export function whileShown(say: () => void): () => void {
  const timer = setInterval(() => {
    if (!document.hidden) say()
  }, HERE_EVERY_MS)
  const shown = () => {
    if (!document.hidden) say()
  }
  document.addEventListener('visibilitychange', shown)
  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', shown)
  }
}
