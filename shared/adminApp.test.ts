import { describe, expect, it } from 'vitest'
import page from '../index.html?raw'
import { ADMIN_APP, SITE_APP, asAdminApp, isAdminPage } from './adminApp'

const count = (text: string, part: string) => text.split(part).length - 1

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
