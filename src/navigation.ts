import { useSyncExternalStore } from 'react'
import { ADMIN_PATH, isAdminPath } from '../shared/adminApp'
import { FEEDBACK_PAGE } from '../shared/feedback'
import { SitePath } from '../shared/sitePages'

export const Path = {
  ...SitePath,
  ADMIN: ADMIN_PATH,
  ADMIN_RACES: `${ADMIN_PATH}/races`,
  ADMIN_POSTS: `${ADMIN_PATH}/posts`,
  ADMIN_PHOTOS: `${ADMIN_PATH}/photos`,
  ADMIN_QUESTIONS: `${ADMIN_PATH}/questions`,
  ADMIN_FORECAST: `${ADMIN_PATH}/forecast`,
  ADMIN_FEEDBACK: FEEDBACK_PAGE,
} as const

const NAVIGATE = 'track:navigate'

// Every move between pages, Back and Forward too.
let moves = 0
window.addEventListener('popstate', () => moves++)

function subscribe(onChange: () => void) {
  window.addEventListener('popstate', onChange)
  window.addEventListener(NAVIGATE, onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener(NAVIGATE, onChange)
  }
}

/** Whether a path is in the admin section, which has its own menu. */
export { isAdminPath }

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname)
}

/**
 * How many times the page has moved: changes on a link to the page that's
 * showing, with another search, where the path alone doesn't.
 */
export function useMoves(): number {
  return useSyncExternalStore(subscribe, () => moves)
}

export function navigate(path: string) {
  moves++
  window.history.pushState(null, '', path)
  window.dispatchEvent(new Event(NAVIGATE))
  window.scrollTo(0, 0)
}
