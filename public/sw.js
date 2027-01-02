// Shows the site's alerts (D28), and opens the page an alert is about when
// it's tapped. It caches none of the site: the site works as it always has.
// It keeps only the words of the alert last tapped, for the page it opens
// to show whole (src/tappedAlert.ts): a phone cuts a long alert short.

/** Where the tapped alert's words are kept: as ALERT_WORDS_CACHE and alertWordsKey in src/tappedAlert.ts. */
const ALERT_WORDS_CACHE = 'alert-words'
const alertWordsKey = (id) => `/alert-words/${id}`

// Caching none of the site, a new version can take over at once.
self.addEventListener('install', () => {
  self.skipWaiting()
})

/** What to show for a message that can't be read: something, always. */
const FALLBACK = {
  title: 'Oak Mountain BMX',
  body: 'Check the site for the latest.',
  url: '/',
}

self.addEventListener('push', (event) => {
  let alert = FALLBACK
  try {
    alert = { ...FALLBACK, ...event.data.json() }
  } catch {
    // Shown as the fallback: browsers count a push that shows nothing
    // against the site.
  }
  event.waitUntil(
    self.registration.showNotification(alert.title, {
      body: alert.body,
      // A newer alert about the same thing replaces the older one, and
      // rings as the new alert it is (review, 2027-01-02); browsers
      // refuse renotify without a tag, and show nothing at all.
      tag: alert.tag,
      renotify: typeof alert.tag === 'string' && alert.tag !== '',
      icon: '/icon-192.png',
      data: { url: alert.url },
    }),
  )
})

/**
 * Keeps the tapped alert's words, in place of the last one's, under a new
 * name: the name, or null when there are none to keep or they can't be kept.
 */
async function keepWords(notification) {
  if (!notification.title && !notification.body) return null
  try {
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const cache = await self.caches.open(ALERT_WORDS_CACHE)
    for (const old of await cache.keys()) await cache.delete(old)
    await cache.put(
      alertWordsKey(id),
      new Response(
        JSON.stringify({
          title: notification.title || '',
          body: notification.body || '',
        }),
      ),
    )
    return id
  } catch {
    return null
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const asked = new URL(
    (event.notification.data && event.notification.data.url) || '/',
    self.location.origin,
  )
  // Only ever a page on this site.
  const url =
    asked.origin === self.location.origin
      ? asked.href
      : new URL('/', self.location.origin).href
  event.waitUntil(
    keepWords(event.notification).then((id) =>
      self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then((windows) => {
          // The same page, whatever its address carries: a fence alert's
          // clip is in its address, and an open page has taken it out of
          // its own. An iPhone won't open a window for an app already
          // running (user, 2026-12-22), so the page is told what was tapped.
          // Only for an open window on the alert's own page: tapped from
          // another page, an iPhone still opens nothing (PLAN).
          const page = (address) => address.split(/[?#]/)[0]
          const open = windows.find((w) => page(w.url) === page(url))
          if (open) {
            if (open.postMessage)
              open.postMessage({
                type: 'alert',
                id,
                url: new URL(url).pathname + new URL(url).search,
              })
            return open.focus()
          }
          return self.clients.openWindow(id ? `${url}#alert=${id}` : url)
        }),
    ),
  )
})
