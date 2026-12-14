import { ContentType, Header } from '../shared/http'
import { asAdminApp, isAdminPage } from '../shared/adminApp'
import { handle, type Env } from './api'

export interface SiteEnv extends Env {
  /** The site's built pages and files. */
  ASSETS: Fetcher
}

/**
 * What the Worker answers. Cloudflare Access has already checked the
 * sign-in for every /admin address before it gets here (D2).
 */
export async function serve(request: Request, env: SiteEnv): Promise<Response> {
  const { pathname } = new URL(request.url)
  if (!isAdminPage(pathname)) return handle(request, env)
  // The admin's pages: the site's page, as the admin app's (D30).
  const page = await env.ASSETS.fetch(request)
  if (
    !page.ok ||
    !page.headers.get(Header.CONTENT_TYPE)?.startsWith(ContentType.HTML)
  ) {
    return page
  }
  const headers = new Headers(page.headers)
  // Both were the riders' page's.
  headers.delete(Header.CONTENT_LENGTH)
  headers.delete('ETag')
  return new Response(asAdminApp(await page.text()), {
    status: page.status,
    headers,
  })
}
