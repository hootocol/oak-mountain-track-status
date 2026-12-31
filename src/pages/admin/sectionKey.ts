/** Each admin section's opened or closed, kept on this phone under this prefix. */
export const SECTION_KEY_PREFIX = 'admin-section:'

/** The admin page's folding sections, by what each phone remembers them as. */
export const AdminSectionId = {
  TRACK_FORECAST: 'track-forecast',
  PRACTICE: 'practice',
  CLOSURE_LOG: 'closure-log',
  TRACK_CAMERAS: 'track-cameras',
  FENCE_ALERTS: 'fence-alerts',
  VISITORS: 'visitors',
  SITE_UPDATES: 'site-updates',
  FORECAST_ACCURACY: 'forecast-accuracy',
  IMPROVE_FORECAST: 'improve-forecast',
  VOLUNTEER_SIGN: 'volunteer-sign',
} as const

export type AdminSectionId =
  (typeof AdminSectionId)[keyof typeof AdminSectionId]
