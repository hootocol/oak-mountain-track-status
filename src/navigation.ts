import { useSyncExternalStore } from 'react'
import { ADMIN_PATH, isAdminPath } from '../shared/adminApp'
import { FEEDBACK_PAGE } from '../shared/feedback'
import { MOTO_USE_PAGE } from '../shared/motoUse'
import { SitePath } from '../shared/sitePages'

export const Path = {
  ...SitePath,
  ADMIN: ADMIN_PATH,
  ADMIN_RACES: `${ADMIN_PATH}/races`,
  ADMIN_POSTS: `${ADMIN_PATH}/posts`,
  ADMIN_PHOTOS: `${ADMIN_PATH}/photos`,
  ADMIN_QUESTIONS: MOTO_USE_PAGE,
  ADMIN_FORECAST: `${ADMIN_PATH}/forecast`,
  ADMIN_FEEDBACK: FEEDBACK_PAGE,
} as const

/** The schedule's search for clinic days only (user, 2026-12-16). */
export const ScheduleQuery = { SHOW: 'show', CLINICS: 'clinics' } as const

/** "See the clinic dates": the schedule, showing clinic days only. */
export const CLINIC_DATES = `${Path.SCHEDULE}?${ScheduleQuery.SHOW}=${ScheduleQuery.CLINICS}`

/** The pages' menu: a tab bar along the bottom on a phone. */
export const SITE_NAV_CLASS = 'site-nav'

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

/** The address's search (`?show=clinics`), kept up as it changes. */
export function useSearch(): string {
  return useSyncExternalStore(subscribe, () => window.location.search)
}

/**
 * Changes the address in place, as when a page's own control changes what
 * it shows: no new page in Back's history, and no scroll to the top.
 */
export function replacePath(path: string) {
  window.history.replaceState(window.history.state, '', path)
  window.dispatchEvent(new Event(NAVIGATE))
}

export function navigate(path: string) {
  moves++
  window.history.pushState(null, '', path)
  window.dispatchEvent(new Event(NAVIGATE))
  window.scrollTo(0, 0)
}
