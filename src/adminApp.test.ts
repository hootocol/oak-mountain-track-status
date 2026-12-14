// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import siteManifest from '../public/manifest.webmanifest?raw'
import adminManifest from '../public/manifest-admin.webmanifest?raw'
import { SITE_APP } from '../shared/adminApp'
import { ADMIN_APP, useAdminApp } from './adminApp'
import { Path } from './navigation'

// Every picture in public/, by its address on the site.
const pictures = Object.keys(
  import.meta.glob('../public/*.png', { query: '?url' }),
).map((file) => file.replace('../public', ''))

const site = JSON.parse(siteManifest)
const admin = JSON.parse(adminManifest)

describe('the admin app on a phone', () => {
  afterEach(() => {
    document.head.innerHTML = ''
  })

  it('opens at the admin, as an app of its own', () => {
    expect(admin.start_url).toBe(Path.ADMIN)
    expect(admin.scope).toBe(Path.ADMIN)
    expect(admin.id).toBe(Path.ADMIN)
    expect(admin.display).toBe('standalone')
    expect(admin.short_name).not.toBe(site.short_name)
    expect(admin.short_name).toBe(ADMIN_APP.title)
  })

  it('has its own icons, all there, none behind the admin sign-in', () => {
    const icons: string[] = admin.icons.map((icon: { src: string }) => icon.src)
    expect(icons.length).toBeGreaterThan(0)
    for (const src of [...icons, ADMIN_APP.icon, ADMIN_APP.manifest]) {
      // Cloudflare Access guards /admin and what's under it.
      expect(src.startsWith(Path.ADMIN)).toBe(false)
    }
    for (const src of [...icons, ADMIN_APP.icon]) {
      expect(pictures).toContain(src)
      expect(site.icons.map((i: { src: string }) => i.src)).not.toContain(src)
    }
  })

  it('leaves the page as it came while the admin is open, then puts back the riders’ app', () => {
    document.head.innerHTML = `
      <link rel="manifest" href="/manifest.webmanifest" />
      <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
      <meta name="apple-mobile-web-app-title" content="${SITE_APP.title}" />`
    const manifest = () =>
      document.querySelector('link[rel="manifest"]')!.getAttribute('href')
    const icon = () =>
      document
        .querySelector('link[rel="apple-touch-icon"]')!
        .getAttribute('href')
    const title = () =>
      document
        .querySelector('meta[name="apple-mobile-web-app-title"]')!
        .getAttribute('content')
    // Safari reads the manifest as the page loads: switching the icon and
    // name later would show one app and add another.
    const { unmount } = renderHook(() => useAdminApp())
    expect([manifest(), icon(), title()]).toEqual([
      '/manifest.webmanifest',
      '/apple-touch-icon.png',
      SITE_APP.title,
    ])
    unmount()
    expect([manifest(), icon(), title()]).toEqual([
      '/manifest.webmanifest',
      '/apple-touch-icon.png',
      SITE_APP.title,
    ])
  })

  it('puts back the riders’ app on leaving, even when the page came as the admin’s', () => {
    // As the Worker sends an admin page.
    document.head.innerHTML = `<link rel="manifest" href="${ADMIN_APP.manifest}" />`
    const { unmount } = renderHook(() => useAdminApp())
    unmount()
    expect(
      document.querySelector('link[rel="manifest"]')!.getAttribute('href'),
    ).toBe(SITE_APP.manifest)
  })
})
