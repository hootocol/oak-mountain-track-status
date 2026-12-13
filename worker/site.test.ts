/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest'
import page from '../index.html?raw'
import { ADMIN_APP, SITE_APP } from '../shared/adminApp'
import { ApiProblem } from './api'
import { serve, type SiteEnv } from './site'
import { fakeD1 } from './testing/fakeD1'

const SITE = 'https://bmxtrackstatus.com'

/** The site's built pages, as Cloudflare serves them: any page is index.html. */
const ASSETS = {
  fetch: async () =>
    new Response(page, {
      headers: {
        'Content-Type': 'text/html',
        'Content-Length': String(page.length),
        ETag: '"site"',
      },
    }),
} as unknown as Fetcher

const env = () =>
  ({
    DB: fakeD1(),
    ASSETS,
    ADMIN_EMAILS: 'operator@example.com',
  }) as unknown as SiteEnv

describe('the admin pages', () => {
  it('are added to a Home Screen as the admin app, opening at the admin', async () => {
    for (const path of ['/admin', '/admin/races']) {
      const reply = await serve(new Request(SITE + path), env())
      expect(reply.status).toBe(200)
      expect(reply.headers.get('Content-Type')).toBe('text/html')
      // The riders' page's tag, not this one's.
      expect(reply.headers.get('ETag')).toBeNull()
      expect(reply.headers.get('Content-Length')).toBeNull()
      const html = await reply.text()
      expect(html).toContain(`href="${ADMIN_APP.manifest}"`)
      expect(html).not.toContain(`href="${SITE_APP.manifest}"`)
    }
  })

  it('leave the admin API to the API, which still checks the sign-in', async () => {
    const reply = await serve(new Request(`${SITE}/admin/api/status`), env())
    expect(reply.status).toBe(403)
    expect(await reply.json()).toEqual({ error: ApiProblem.SIGN_IN })
  })
})
