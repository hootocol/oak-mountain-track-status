import { useSyncExternalStore } from 'react'

export const Path = {
  HOME: '/',
  SCHEDULE: '/schedule',
  FIND: '/finding-the-track',
  CLOSURES: '/closures',
  ADMIN: '/admin',
  ADMIN_RACES: '/admin/races',
  ADMIN_POSTS: '/admin/posts',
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
export function isAdminPath(path: string): boolean {
  return path === Path.ADMIN || path.startsWith(`${Path.ADMIN}/`)
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname)
}

export function navigate(path: string) {
  window.history.pushState(null, '', path)
  window.dispatchEvent(new Event(NAVIGATE))
  window.scrollTo(0, 0)
}
