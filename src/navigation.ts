import { useSyncExternalStore } from 'react'

export const Path = {
  HOME: '/',
  SCHEDULE: '/schedule',
  FIND: '/finding-the-track',
  CLOSURES: '/closures',
  ADMIN: '/admin',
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

export function usePath(): string {
  return useSyncExternalStore(subscribe, () => window.location.pathname)
}

export function navigate(path: string) {
  window.history.pushState(null, '', path)
  window.dispatchEvent(new Event(NAVIGATE))
  window.scrollTo(0, 0)
}
