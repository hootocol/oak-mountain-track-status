/**
 * The admin as an app of its own on the operator's phone (D30), beside the
 * riders' app. Its files sit outside /admin, which Cloudflare Access guards:
 * a phone fetches them without signing in.
 */
export const ADMIN_PATH = '/admin'

/** The site's API, and the admin's, behind the admin's sign-in. */
export const API = '/api'
export const ADMIN_API = `${ADMIN_PATH}${API}`

/** The riders' app, as the page (index.html) names and pictures it. */
export const SITE_APP = {
  manifest: '/manifest.webmanifest',
  icon: '/apple-touch-icon.png',
  title: 'OMX Status',
} as const

export const ADMIN_APP = {
  manifest: '/manifest-admin.webmanifest',
  icon: '/apple-touch-icon-admin.png',
  title: 'Oak Mtn Admin',
} as const

/** Whether a path is in the admin, its pages or its API. */
export function isAdminPath(path: string): boolean {
  return path === ADMIN_PATH || path.startsWith(`${ADMIN_PATH}/`)
}

/** Whether a path is one of the admin's pages, not its API. */
export function isAdminPage(path: string): boolean {
  return isAdminPath(path) && !path.startsWith(`${ADMIN_API}/`)
}

/**
 * The site's page as the admin app's. Safari reads the manifest, and with it
 * where the app opens, as the page loads: changing it later is too late.
 */
export function asAdminApp(html: string): string {
  return (Object.keys(SITE_APP) as (keyof typeof SITE_APP)[]).reduce(
    (page, key) => page.replace(`"${SITE_APP[key]}"`, `"${ADMIN_APP[key]}"`),
    html,
  )
}
