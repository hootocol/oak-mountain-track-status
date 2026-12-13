// Shows the site's alerts (D28), and opens the page an alert is about when
// it's tapped. It caches nothing: the site works as it always has.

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
      // A newer alert about the same thing replaces the older one.
      tag: alert.tag,
      icon: '/icon-192.png',
      data: { url: alert.url },
    }),
  )
})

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
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((windows) => {
        const open = windows.find((w) => w.url === url)
        return open ? open.focus() : self.clients.openWindow(url)
      }),
  )
})
