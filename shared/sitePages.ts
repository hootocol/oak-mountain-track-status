/** The rider site's own pages, by path; the admin's are under ADMIN_PATH. */
export const SitePath = {
  HOME: '/',
  SCHEDULE: '/schedule',
  FIND: '/finding-the-track',
  CLOSURES: '/closures',
  /** Riders' points, from USA BMX's standings (D44). */
  RIDERS: '/rider-points',
  /** What the site keeps, and why: COPPA's notice (user, 2026-12-22). */
  PRIVACY: '/privacy',
  /** Volunteers signing up to help run races (PLAN item 19). */
  VOLUNTEER: '/volunteer',
} as const
export type SitePath = (typeof SitePath)[keyof typeof SitePath]

const SITE_PATHS = new Set<unknown>(Object.values(SitePath))

/** Whether a value is one of the rider site's pages. */
export const isSitePath = (value: unknown): value is SitePath =>
  SITE_PATHS.has(value)
