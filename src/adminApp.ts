import { useEffect } from 'react'
import { SITE_APP } from '../shared/adminApp'

export { ADMIN_APP } from '../shared/adminApp'

/** Where the page's head (index.html) names and pictures the app. */
const HEAD: Record<
  keyof typeof SITE_APP,
  { selector: string; attribute: string }
> = {
  manifest: { selector: 'link[rel="manifest"]', attribute: 'href' },
  icon: { selector: 'link[rel="apple-touch-icon"]', attribute: 'href' },
  title: {
    selector: 'meta[name="apple-mobile-web-app-title"]',
    attribute: 'content',
  },
}

/**
 * The Worker sends the admin's pages as the admin app's (D30). On leaving
 * for the site without loading a page, the page is the riders' app again.
 * Nothing switches to the admin app here: Safari reads the manifest, and so
 * where the app opens, as the page loads, so a later switch would show the
 * admin's icon and name but add the riders' app.
 */
export function useAdminApp() {
  useEffect(
    () => () => {
      for (const key of Object.keys(HEAD) as (keyof typeof SITE_APP)[]) {
        const { selector, attribute } = HEAD[key]
        document.head
          .querySelector(selector)
          ?.setAttribute(attribute, SITE_APP[key])
      }
    },
    [],
  )
}
