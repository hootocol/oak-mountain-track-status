/**
 * A phone cuts a long alert short, and tapping it used to lose the rest
 * (user, 2026-12-17). The service worker (public/sw.js, which can't import
 * this) keeps the tapped alert's title and words in a cache under a name it
 * puts in the address it opens, `#alert=<name>`, or sends to a page already
 * open; the page shows them whole. Only words a tap kept are shown, so a
 * link someone makes up can't put words on the site.
 */
export const ALERT_WORDS_CACHE = 'alert-words'

/** Where a tapped alert's words are kept, by its name. */
export const alertWordsKey = (id: string) => `/alert-words/${id}`

/** A tapped alert's words, as the phone showed them, cut short or not. */
export interface AlertWords {
  title: string
  body: string
}

/** Longer than any alert the site sends: anything longer isn't one. */
const MAX_WORDS = 1000

/** The name of a tapped alert in an address's `#alert=<name>`, if there is one. */
export function alertIdIn(hash: string): string | null {
  return /^#alert=([\w-]{1,40})$/.exec(hash)?.[1] ?? null
}

/**
 * The words kept for a tapped alert: null if none were kept. Left in the
 * cache, so reading twice finds them twice; the next tap replaces them.
 */
export async function tappedAlertWords(id: string): Promise<AlertWords | null> {
  try {
    const cache = await caches.open(ALERT_WORDS_CACHE)
    const key = alertWordsKey(id)
    const kept = await cache.match(key)
    if (!kept) return null
    const { title, body } = (await kept.json()) as Record<string, unknown>
    if (typeof title !== 'string' || typeof body !== 'string') return null
    if (title.length + body.length > MAX_WORDS) return null
    return { title, body }
  } catch {
    // No caches here (an old browser, a private window): nothing to show.
    return null
  }
}
