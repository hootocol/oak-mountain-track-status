import { describe, expect, it, vi } from 'vitest'
import code from '../public/sw.js?raw'

/** Runs public/sw.js against a stand-in for the service worker's world. */
function serviceWorker(windows: { url: string; focus: () => void }[] = []) {
  const listeners = new Map<string, (event: unknown) => void>()
  const self = {
    addEventListener: (type: string, listener: (event: unknown) => void) =>
      listeners.set(type, listener),
    location: { origin: 'https://bmxtrackstatus.com' },
    registration: { showNotification: vi.fn(async () => {}) },
    clients: {
      matchAll: vi.fn(async () => windows),
      openWindow: vi.fn(async () => null),
    },
  }
  new Function('self', code)(self)
  const fire = async (type: string, event: object) => {
    let waited: Promise<unknown> = Promise.resolve()
    listeners.get(type)?.({
      ...event,
      waitUntil: (work: Promise<unknown>) => (waited = work),
    })
    await waited
  }
  return { self, fire }
}

const ALERT = {
  title: 'The track is closed',
  body: "It's wet. You'll get another alert when it opens.",
  url: '/',
  tag: 'track',
}

describe('the service worker', () => {
  it('shows an alert, replacing an older one about the same thing', async () => {
    const { self, fire } = serviceWorker()
    await fire('push', { data: { json: () => ALERT } })
    expect(self.registration.showNotification).toHaveBeenCalledWith(
      ALERT.title,
      {
        body: ALERT.body,
        tag: ALERT.tag,
        icon: '/icon-192.png',
        data: { url: ALERT.url },
      },
    )
  })

  it('still shows something for a message it can’t read', async () => {
    const { self, fire } = serviceWorker()
    await fire('push', {
      data: {
        json: () => {
          throw new SyntaxError('not JSON')
        },
      },
    })
    expect(self.registration.showNotification).toHaveBeenCalledWith(
      'Oak Mountain BMX',
      expect.objectContaining({ body: 'Check the site for the latest.' }),
    )
  })

  it('opens only pages on this site', async () => {
    const { self, fire } = serviceWorker()
    await fire('notificationclick', {
      notification: {
        close: () => {},
        data: { url: 'https://elsewhere.example/x' },
      },
    })
    expect(self.clients.openWindow).toHaveBeenCalledWith(
      'https://bmxtrackstatus.com/',
    )
  })

  it('opens the page an alert is about, or brings it forward', async () => {
    const close = vi.fn()
    const { self, fire } = serviceWorker()
    await fire('notificationclick', {
      notification: { close, data: { url: '/schedule' } },
    })
    expect(close).toHaveBeenCalled()
    expect(self.clients.openWindow).toHaveBeenCalledWith(
      'https://bmxtrackstatus.com/schedule',
    )

    const focus = vi.fn()
    const open = serviceWorker([{ url: 'https://bmxtrackstatus.com/', focus }])
    await open.fire('notificationclick', {
      notification: { close, data: { url: '/' } },
    })
    expect(focus).toHaveBeenCalled()
    expect(open.self.clients.openWindow).not.toHaveBeenCalled()
  })
})
