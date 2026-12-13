import { useEffect } from 'react'

/**
 * The admin as an app of its own on the operator's phone (D30). Its files sit
 * outside /admin, which Cloudflare Access guards: a phone fetches them
 * without signing in.
 */
export const ADMIN_APP = {
  manifest: '/manifest-admin.webmanifest',
  icon: '/apple-touch-icon-admin.png',
  title: 'Oak Mtn Admin',
} as const

/** Where each is set in the page's head (index.html), and how. */
const HEAD = [
  {
    selector: 'link[rel="manifest"]',
    attribute: 'href',
    value: ADMIN_APP.manifest,
  },
  {
    selector: 'link[rel="apple-touch-icon"]',
    attribute: 'href',
    value: ADMIN_APP.icon,
  },
  {
    selector: 'meta[name="apple-mobile-web-app-title"]',
    attribute: 'content',
    value: ADMIN_APP.title,
  },
] as const

/**
 * While the admin is open, Add to Home Screen adds the admin app, not the
 * riders' one. Puts the page back on leaving.
 */
export function useAdminApp() {
  useEffect(() => {
    const undo = HEAD.flatMap(({ selector, attribute, value }) => {
      const tag = document.head.querySelector(selector)
      if (!tag) return []
      const was = tag.getAttribute(attribute)
      tag.setAttribute(attribute, value)
      return [
        () =>
          was === null
            ? tag.removeAttribute(attribute)
            : tag.setAttribute(attribute, was),
      ]
    })
    return () => {
      for (const put of undo) put()
    }
  }, [])
}
