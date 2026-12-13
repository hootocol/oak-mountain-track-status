import { VISIT_PATH } from '../shared/visits'
import { isAdminPath } from './navigation'

/**
 * Tells the site a page was loaded, for the visitor counts (D26). The
 * operator's own admin pages aren't counted. Fire and forget: the page never
 * waits on it, and a failure is nobody's problem.
 */
export function countVisit(path: string) {
  // Admin pages, and browsers run by a script.
  if (isAdminPath(path) || navigator.webdriver) return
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
  fetch(VISIT_PATH, { method: 'POST', keepalive: true }).catch(() => {})
}
