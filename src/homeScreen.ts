/**
 * Opened from an iPhone's or iPad's Home Screen, as an app: the only place an
 * iPhone shows a site's alerts (D28), and where its speech recognition hears
 * nothing (D31).
 */
export const inHomeScreenApp = () =>
  (navigator as { standalone?: boolean }).standalone === true
