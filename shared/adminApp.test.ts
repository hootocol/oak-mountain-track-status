import { describe, expect, it } from 'vitest'
import page from '../index.html?raw'
import siteManifest from '../public/manifest.webmanifest?raw'
import { ADMIN_ALERTS, RIDER_ALERTS } from '../src/components/alertsSources'
import { ADMIN_APP, SITE_APP, asAdminApp, isAdminPage } from './adminApp'

const count = (text: string, part: string) => text.split(part).length - 1

describe("the riders' app on a phone", () => {
  it('is named OMX Status on the Home Screen, everywhere (user, 2026-12-14)', () => {
    expect(SITE_APP.title).toBe('OMX Status')
    expect(JSON.parse(siteManifest).short_name).toBe(SITE_APP.title)
    expect(page).toContain(
      `<meta name="apple-mobile-web-app-title" content="${SITE_APP.title}" />`,
    )
    // The steps to turn on alerts name the app as the Home Screen shows it,
    // the admin's on the admin page's bell (user, 2026-12-15).
    expect(RIDER_ALERTS.app).toBe(SITE_APP.title)
    expect(ADMIN_ALERTS.app).toBe(ADMIN_APP.title)
  })
})

describe('the admin app’s page', () => {
  it('is the site’s page, named and pictured as the admin app from the start', () => {
    // Each is in the page once, so a change there can't slip past.
    for (const value of Object.values(SITE_APP)) {
      expect(count(page, `"${value}"`)).toBe(1)
    }
    const admin = asAdminApp(page)
    for (const value of Object.values(ADMIN_APP)) {
      expect(count(admin, `"${value}"`)).toBe(1)
    }
    for (const value of Object.values(SITE_APP)) {
      expect(admin).not.toContain(`"${value}"`)
    }
    // Nothing else changes.
    expect(admin.length - page.length).toBe(
      Object.keys(SITE_APP).reduce(
        (sum, key) =>
          sum +
          ADMIN_APP[key as keyof typeof ADMIN_APP].length -
          SITE_APP[key as keyof typeof SITE_APP].length,
        0,
      ),
    )
  })

  it('is every admin page, but not the admin API', () => {
    expect(isAdminPage('/admin')).toBe(true)
    expect(isAdminPage('/admin/')).toBe(true)
    expect(isAdminPage('/admin/races')).toBe(true)
    expect(isAdminPage('/admin/api/status')).toBe(false)
    expect(isAdminPage('/administrator')).toBe(false)
    expect(isAdminPage('/')).toBe(false)
  })
})
