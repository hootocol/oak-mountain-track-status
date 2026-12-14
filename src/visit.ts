import { Method } from '../shared/http'
import { VISIT_PATH } from '../shared/visits'
import { cameFromUpdate } from './appUpdate'
import { isAdminPath } from './navigation'

/**
 * Tells the site a page was loaded, for the visitor counts (D26). The
 * operator's own admin pages aren't counted. Fire and forget: the page never
 * waits on it, and a failure is nobody's problem.
 */
export function countVisit(path: string) {
  // Admin pages, browsers run by a script, and a page reloading itself into a
  // new version.
  if (isAdminPath(path) || navigator.webdriver || cameFromUpdate()) return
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
  if (navigator.sendBeacon?.(VISIT_PATH)) return
  fetch(VISIT_PATH, { method: Method.POST, keepalive: true }).catch(() => {})
}
