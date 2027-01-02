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
  // A repeat about the same thing is a new alert (review, 2027-01-02).
  it('shows an alert, replacing an older one about the same thing, and rings again', async () => {
    const { self, fire } = serviceWorker()
    await fire('push', { data: { json: () => ALERT } })
    expect(self.registration.showNotification).toHaveBeenCalledWith(
      ALERT.title,
      {
        body: ALERT.body,
        tag: ALERT.tag,
        renotify: true,
        icon: '/icon-192.png',
        data: { url: ALERT.url },
      },
    )
  })

  // An empty tag is no tag: renotify with it would show nothing at all.
  it('shows an alert with an empty tag without ringing again', async () => {
    const { self, fire } = serviceWorker()
    await fire('push', { data: { json: () => ({ ...ALERT, tag: '' }) } })
    expect(self.registration.showNotification).toHaveBeenCalledWith(
      ALERT.title,
      expect.objectContaining({ renotify: false }),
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
      // With no tag, as browsers refuse renotify without one.
      expect.objectContaining({
        body: 'Check the site for the latest.',
        renotify: false,
      }),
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

  // The fence alert's address carries its clip, which the open page has
  // already taken out of its own: it never matched, and an iPhone ignores
  // opening a window for an app already running (user, 2026-12-22).
  it("tells a page already open the tapped alert's address, which may carry a fence clip", async () => {
    const focus = vi.fn()
    const postMessage = vi.fn()
    const { self, fire } = serviceWorker([
      { url: 'https://bmxtrackstatus.com/#top', focus, postMessage },
    ])
    await fire('notificationclick', {
      notification: {
        close: () => {},
        title: "Someone's at the track",
        body: 'Gate camera, 11:40 pm, track closed. Tap to watch.',
        data: { url: '/?fence-clip=7' },
      },
    })
    expect(focus).toHaveBeenCalled()
    expect(self.clients.openWindow).not.toHaveBeenCalled()
    const [message] = postMessage.mock.calls[0] as [{ url: string }]
    expect(message.url).toBe('/?fence-clip=7')
  })

  it('tells an open page of a release alert, and of an alert for it while its own address has a query', async () => {
    for (const [open, tapped] of [
      ['https://bmxtrackstatus.com/', '/?whats-new'],
      ['https://bmxtrackstatus.com/?whats-new', '/'],
    ]) {
      const postMessage = vi.fn()
      const { self, fire } = serviceWorker([
        { url: open, focus: vi.fn(), postMessage },
      ])
      await fire('notificationclick', {
        notification: { close: () => {}, data: { url: tapped } },
      })
      expect(self.clients.openWindow).not.toHaveBeenCalled()
      expect((postMessage.mock.calls[0][0] as { url: string }).url).toBe(tapped)
    }
  })

  it('tells an open page only an address on this site', async () => {
    const postMessage = vi.fn()
    const { fire } = serviceWorker([
      { url: 'https://bmxtrackstatus.com/', focus: vi.fn(), postMessage },
    ])
    await fire('notificationclick', {
      notification: {
        close: () => {},
        data: { url: 'https://elsewhere.example/?fence-clip=7' },
      },
    })
    expect((postMessage.mock.calls[0][0] as { url: string }).url).toBe('/')
  })

  it('opens a page of its own for an alert about another page', async () => {
    const focus = vi.fn()
    const { self, fire } = serviceWorker([
      {
        url: 'https://bmxtrackstatus.com/schedule',
        focus,
        postMessage: vi.fn(),
      },
    ])
    await fire('notificationclick', {
      notification: { close: () => {}, data: { url: '/?fence-clip=7' } },
    })
    expect(focus).not.toHaveBeenCalled()
    expect(self.clients.openWindow).toHaveBeenCalledWith(
      'https://bmxtrackstatus.com/?fence-clip=7',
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
