/**
 * Opened from an iPhone's or iPad's Home Screen, as an app: the only place an
 * iPhone shows a site's alerts (D28), and where its speech recognition hears
 * nothing (D31).
 */
export const inHomeScreenApp = () =>
  (navigator as { standalone?: boolean }).standalone === true

/**
 * Where an iPhone's Safari keeps Share, the first tap of Add to Home Screen
 * (user, 2027-01-01): from iOS 26, behind the menu button at the left of the
 * address; before that, in the middle of the toolbar.
 */
export const SafariBar = {
  MENU: 'menu',
  SHARE: 'share',
} as const
export type SafariBar = (typeof SafariBar)[keyof typeof SafariBar]

/**
 * Safari names itself by its version; other iPhone browsers add their own
 * name. Brave, and the Safari view other apps open links in, say exactly what
 * Safari says, so they get Safari's row.
 */
const OTHER_BROWSER =
  /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|Ddg\/|UCBrowser|YaBrowser|GSA\/|FBAN|FBAV|Instagram/

/**
 * Which Safari bar this is, on an iPhone or iPod touch only: null for an iPad
 * (Share sits at the top), another browser or app, or anything else, where
 * the written steps are given instead.
 */
export function safariBar(
  userAgent: string = navigator.userAgent,
): SafariBar | null {
  if (!/iPhone|iPod/.test(userAgent) || OTHER_BROWSER.test(userAgent)) {
    return null
  }
  const version = /Version\/(\d+)/.exec(userAgent)
  if (version === null || !/Safari\//.test(userAgent)) return null
  return Number(version[1]) >= 26 ? SafariBar.MENU : SafariBar.SHARE
}
