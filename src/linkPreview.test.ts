import { describe, expect, it } from 'vitest'
import { SITE_DOMAIN } from '../shared/place'
import page from '../index.html?raw'

// The picture itself, in public/: an empty list if it's missing.
const pictures = import.meta.glob('../public/og-image.png', { query: '?url' })

/** The content of `<meta property="…">` (or `name="…"`) in the page's head. */
function meta(key: string): string | undefined {
  const tag = page.match(
    new RegExp(`<meta\\s+(?:property|name)="${key}"\\s+content="([^"]*)"`),
  )
  return tag?.[1]
}

describe('the link preview on Facebook and elsewhere', () => {
  it('shows the preview picture, by its full address', () => {
    const image = meta('og:image')
    // Facebook ignores a relative address, and keeps a picture by its
    // address: a new picture needs a new ?v= (Moto waving: user, 2026-12-15).
    expect(image).toBe(`https://${SITE_DOMAIN}/og-image.png?v=2`)
    expect(Object.keys(pictures)).toEqual(['../public/og-image.png'])
    expect(meta('og:image:width')).toBe('1200')
    expect(meta('og:image:height')).toBe('630')
    expect(meta('og:image:alt')).toBeTruthy()
    expect(meta('twitter:card')).toBe('summary_large_image')
  })

  it('names the site and says what it is', () => {
    expect(meta('og:url')).toBe(`https://${SITE_DOMAIN}/`)
    expect(meta('og:title')).toBe('Oak Mountain BMX Track Status')
    expect(meta('og:description')).toBe(meta('description'))
    expect(meta('og:site_name')).toBe('Oak Mountain BMX')
  })
})
