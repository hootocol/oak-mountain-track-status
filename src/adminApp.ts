import { useEffect } from 'react'
import { ADMIN_APP, SITE_APP } from '../shared/adminApp'

export { ADMIN_APP }

type App = typeof ADMIN_APP | typeof SITE_APP

/** Where the page's head (index.html) names and pictures the app. */
const HEAD: Record<keyof App, { selector: string; attribute: string }> = {
  manifest: { selector: 'link[rel="manifest"]', attribute: 'href' },
  icon: { selector: 'link[rel="apple-touch-icon"]', attribute: 'href' },
  title: {
    selector: 'meta[name="apple-mobile-web-app-title"]',
    attribute: 'content',
  },
}

function nameThePage(app: App) {
  for (const key of Object.keys(HEAD) as (keyof App)[]) {
    const { selector, attribute } = HEAD[key]
    document.head.querySelector(selector)?.setAttribute(attribute, app[key])
  }
}

/**
 * While the admin is open, the page is the admin app's, and the riders'
 * again on leaving for the site. The Worker sends the admin's pages that way
 * from the start (D30), which Safari needs; this covers moving between the
 * two without loading a page.
 */
export function useAdminApp() {
  useEffect(() => {
    nameThePage(ADMIN_APP)
    return () => nameThePage(SITE_APP)
  }, [])
}
