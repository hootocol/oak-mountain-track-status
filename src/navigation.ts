import { useSyncExternalStore } from 'react'
import { ADMIN_PATH, isAdminPath } from '../shared/adminApp'

export const Path = {
  HOME: '/',
  SCHEDULE: '/schedule',
  FIND: '/finding-the-track',
  CLOSURES: '/closures',
  ADMIN: ADMIN_PATH,
  ADMIN_RACES: `${ADMIN_PATH}/races`,
  ADMIN_POSTS: `${ADMIN_PATH}/posts`,
  ADMIN_QUESTIONS: `${ADMIN_PATH}/questions`,
  ADMIN_FORECAST: `${ADMIN_PATH}/forecast`,
} as const

const NAVIGATE = 'track:navigate'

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

export function navigate(path: string) {
  window.history.pushState(null, '', path)
  window.dispatchEvent(new Event(NAVIGATE))
  window.scrollTo(0, 0)
}
