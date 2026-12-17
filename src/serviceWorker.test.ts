import { describe, expect, it, vi } from 'vitest'
import code from '../public/sw.js?raw'
import { ALERT_WORDS_CACHE, alertWordsKey } from './tappedAlert'

/** Runs public/sw.js against a stand-in for the service worker's world. */
function serviceWorker(
  windows: {
    url: string
    focus: () => void
    postMessage?: (message: unknown) => void
  }[] = [],
) {
  const listeners = new Map<string, (event: unknown) => void>()
  // The alert words kept for the page a tap opens, by cache and key.
  const kept = new Map<string, Map<string, string>>()
  const self = {
    caches: {
      open: vi.fn(async (name: string) => {
        const cache = kept.get(name) ?? new Map<string, string>()
        kept.set(name, cache)
        return {
          put: async (key: string, response: Response) => {
            cache.set(key, await response.text())
          },
          keys: async () => [...cache.keys()].map((url) => ({ url })),
          delete: async (key: string | { url: string }) =>
            cache.delete(typeof key === 'string' ? key : key.url),
        }
      }),
    },
    skipWaiting: vi.fn(async () => {}),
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
  return { self, fire, kept }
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

  // A long alert is cut short on the phone; tapping it used to lose the rest
  // (user, 2026-12-17). The page it opens shows it whole.
  it('keeps the whole alert for the page a tap opens, by a name in the address', async () => {
    const { self, fire, kept } = serviceWorker()
    await fire('notificationclick', {
      notification: {
        close: () => {},
        title: ALERT.title,
        body: ALERT.body,
        data: { url: '/schedule' },
      },
    })
    const [opened] = self.clients.openWindow.mock.calls[0] as unknown as [
      string,
    ]
    const id = opened.match(
      /^https:\/\/bmxtrackstatus\.com\/schedule#alert=([\w-]+)$/,
    )?.[1]
    expect(id).toBeDefined()
    expect(
      JSON.parse(kept.get(ALERT_WORDS_CACHE)!.get(alertWordsKey(id!))!),
    ).toEqual({ title: ALERT.title, body: ALERT.body })
  })

  it('tells a page already open which alert was tapped, and brings it forward', async () => {
    const focus = vi.fn()
    const postMessage = vi.fn()
    const { self, fire, kept } = serviceWorker([
      { url: 'https://bmxtrackstatus.com/', focus, postMessage },
    ])
    await fire('notificationclick', {
      notification: {
        close: () => {},
        title: ALERT.title,
        body: ALERT.body,
        data: { url: '/' },
      },
    })
    expect(focus).toHaveBeenCalled()
    expect(self.clients.openWindow).not.toHaveBeenCalled()
    const [message] = postMessage.mock.calls[0] as [
      { type: string; id: string },
    ]
    expect(message.type).toBe('alert')
    expect(kept.get(ALERT_WORDS_CACHE)!.has(alertWordsKey(message.id))).toBe(
      true,
    )
  })

  it('keeps only the newest tapped alert', async () => {
    const { fire, kept } = serviceWorker()
    for (const body of ['First.', 'Second.'])
      await fire('notificationclick', {
        notification: {
          close: () => {},
          title: 'Practice update',
          body,
          data: { url: '/' },
        },
      })
    const words = [...kept.get(ALERT_WORDS_CACHE)!.values()]
    expect(words).toHaveLength(1)
    expect(JSON.parse(words[0]).body).toBe('Second.')
  })

  it('takes over from an older version at once: it caches none of the site', async () => {
    const { self, fire } = serviceWorker()
    await fire('install', {})
    expect(self.skipWaiting).toHaveBeenCalled()
  })
})
