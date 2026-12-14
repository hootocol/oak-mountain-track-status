// @vitest-environment jsdom
import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CHECK_EVERY_MS,
  IDLE_MS,
  RETRY_AFTER_MS,
  builtScript,
  cameFromUpdate,
  useAppUpdate,
} from './appUpdate'

/** The page as a deploy builds it, loading its script by a hashed name. */
const built = (script: string) =>
  `<!doctype html><html><head><script type="module" crossorigin src="${script}"></script></head><body><div id="root"></div></body></html>`

const RUNNING = '/assets/index-old111.js'
const NEWER = '/assets/index-new222.js'

let visibility: DocumentVisibilityState = 'visible'

function show(state: DocumentVisibilityState) {
  visibility = state
  document.dispatchEvent(new Event('visibilitychange'))
}

/** The site as it is now: the page it would send for a fresh open. */
function fakeSite(script: string | 'fails') {
  const fetch = vi.fn(async () =>
    script === 'fails'
      ? new Response('', { status: 503 })
      : new Response(built(script), {
          headers: { 'Content-Type': 'text/html' },
        }),
  )
  vi.stubGlobal('fetch', fetch)
  return fetch
}

function start() {
  const reload = vi.fn()
  renderHook(() => useAppUpdate({ reload }))
  return reload
}

/** Lets a look for a new version finish. */
const settle = () => vi.advanceTimersByTimeAsync(0)

beforeEach(() => {
  vi.useFakeTimers()
  visibility = 'visible'
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  })
  document.head.innerHTML = `<script type="module" crossorigin src="${RUNNING}"></script>`
  document.body.innerHTML = ''
  sessionStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('reading which version a page is', () => {
  it("is the hashed script a deploy's page loads", () => {
    expect(builtScript(built('/assets/index-CfdLfM9Y.js'))).toBe(
      '/assets/index-CfdLfM9Y.js',
    )
    expect(
      builtScript('<script type="module" src="/src/main.tsx"></script>'),
    ).toBeNull()
    expect(builtScript('Not a page')).toBeNull()
  })
})

describe('a new version, without closing the app (user, 2026-12-14)', () => {
  it('comes in as the rider comes back to the app', async () => {
    const fetch = fakeSite(NEWER)
    const reload = start()
    show('hidden')
    show('visible')
    await settle()
    expect(reload).toHaveBeenCalledTimes(1)
    // A fresh copy, not one the phone kept.
    expect(fetch).toHaveBeenCalledWith('/', { cache: 'no-store' })
  })

  it('comes in while the app is away, once a look has found it', async () => {
    fakeSite(NEWER)
    const reload = start()
    // Being used: the half-hourly look finds it, but waits.
    for (let i = 0; i < 6; i++) {
      document.dispatchEvent(new Event('pointerdown'))
      await vi.advanceTimersByTimeAsync(CHECK_EVERY_MS / 6)
    }
    expect(reload).not.toHaveBeenCalled()
    show('hidden')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('comes in on a page left open and untouched for a while, like overnight', async () => {
    fakeSite(NEWER)
    const reload = start()
    await vi.advanceTimersByTimeAsync(Math.max(CHECK_EVERY_MS, IDLE_MS))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('leaves a page alone when there is nothing new', async () => {
    fakeSite(RUNNING)
    const reload = start()
    show('hidden')
    show('visible')
    await vi.advanceTimersByTimeAsync(Math.max(CHECK_EVERY_MS, IDLE_MS) * 3)
    show('hidden')
    expect(reload).not.toHaveBeenCalled()
  })

  it("leaves a page alone when the site can't be reached", async () => {
    fakeSite('fails')
    const reload = start()
    show('hidden')
    show('visible')
    await settle()
    expect(reload).not.toHaveBeenCalled()
  })

  it('waits while a pane is open, like Moto or feedback, then comes in', async () => {
    fakeSite(NEWER)
    const reload = start()
    document.body.innerHTML = '<div role="dialog" aria-modal="true"></div>'
    show('hidden')
    show('visible')
    await settle()
    show('hidden')
    expect(reload).not.toHaveBeenCalled()
    show('visible')
    document.body.innerHTML = ''
    show('hidden')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('waits while something typed is still on the page', async () => {
    fakeSite(NEWER)
    const reload = start()
    document.body.innerHTML = '<textarea></textarea><input type="checkbox" />'
    const field = document.querySelector('textarea')!
    field.value = 'Half a post'
    field.dispatchEvent(new Event('input', { bubbles: true }))
    show('hidden')
    show('visible')
    await settle()
    show('hidden')
    expect(reload).not.toHaveBeenCalled()
    // Emptied on purpose is a change too, until it's off the page.
    show('visible')
    field.value = ''
    show('hidden')
    expect(reload).not.toHaveBeenCalled()
    show('visible')
    field.remove()
    // A tick in a box isn't something to lose.
    const box = document.querySelector('input')!
    box.checked = true
    box.dispatchEvent(new Event('input', { bubbles: true }))
    show('hidden')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('waits on an open page that is being used', async () => {
    fakeSite(NEWER)
    const reload = start()
    for (let i = 0; i < 12; i++) {
      await vi.advanceTimersByTimeAsync(IDLE_MS / 2)
      document.dispatchEvent(new Event('keydown'))
    }
    expect(reload).not.toHaveBeenCalled()
  })

  it('waits when the rider starts using the page while it looks (review, 2026-12-14)', async () => {
    let answer: (page: Response) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            answer = resolve
          }),
      ),
    )
    const reload = start()
    show('hidden')
    show('visible')
    // A slow signal at the track: they start scrolling before it answers.
    document.dispatchEvent(new Event('scroll'))
    answer(new Response(built(NEWER)))
    await settle()
    expect(reload).not.toHaveBeenCalled()
    show('hidden')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('comes in when a page restored by Back is shown again', async () => {
    fakeSite(NEWER)
    const reload = start()
    window.dispatchEvent(
      Object.assign(new Event('pageshow'), { persisted: true }),
    )
    await settle()
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('tries a version again after a while, if the first try came back old (review, 2026-12-14)', async () => {
    fakeSite(NEWER)
    start()
    show('hidden')
    show('visible')
    await settle()
    // As if the reload brought back the old page after all.
    cleanup()
    const again = start()
    await vi.advanceTimersByTimeAsync(RETRY_AFTER_MS)
    show('hidden')
    show('visible')
    await settle()
    expect(again).toHaveBeenCalledTimes(1)
  })

  it("isn't counted as a visit: the page that comes in knows it came from an update (review, 2026-12-14)", async () => {
    fakeSite(NEWER)
    start()
    expect(cameFromUpdate()).toBe(false)
    show('hidden')
    show('visible')
    await settle()
    // The new page, loading: once only, so a rider's own reload still counts.
    expect(cameFromUpdate()).toBe(true)
    expect(cameFromUpdate()).toBe(false)
  })

  it('tries once for a version, so a page that keeps coming back old never loops', async () => {
    fakeSite(NEWER)
    const reload = start()
    show('hidden')
    expect(reload).not.toHaveBeenCalled()
    show('visible')
    await settle()
    expect(reload).toHaveBeenCalledTimes(1)
    // As if the reload brought back the old page after all.
    const again = start()
    show('hidden')
    show('visible')
    await settle()
    expect(again).not.toHaveBeenCalled()
  })

  it('does nothing while the site is being worked on, before it is built', async () => {
    document.head.innerHTML =
      '<script type="module" src="/src/main.tsx"></script>'
    const fetch = fakeSite(NEWER)
    const reload = start()
    show('hidden')
    show('visible')
    await vi.advanceTimersByTimeAsync(IDLE_MS * 2)
    expect(fetch).not.toHaveBeenCalled()
    expect(reload).not.toHaveBeenCalled()
  })
})
