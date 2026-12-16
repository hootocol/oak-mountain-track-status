import { useEffect } from 'react'

/**
 * A new version without closing the app (user, 2026-12-14). A phone keeps a
 * page it has put away just as it was, so an open app never sees a new
 * version until it's closed. Instead the page looks for one, and reloads
 * itself, on the same page, only at a moment nobody is using it: as the app
 * goes away or comes back, or when it's been left untouched on screen.
 */

/** How often an open page on screen looks for a new version. */
export const CHECK_EVERY_MS = 30 * 60_000
/** How long a page on screen goes untouched before it counts as not in use. */
export const IDLE_MS = 30 * 60_000

/**
 * The version a reload was last for, and when, so a page that comes back old
 * doesn't loop: that version is tried again only after a while.
 */
const RELOADED_FOR_KEY = 'reloaded-for'
export const RETRY_AFTER_MS = 60 * 60_000
/** Set just before reloading, for the page that comes in. */
const UPDATED_KEY = 'updated'

/** The site's page as a fresh open gets it: free, from Cloudflare's files. */
const FRESH_PAGE = '/'

const BUILT_SCRIPT = /<script\b[^>]*\bsrc="(\/assets\/[^"]+\.js)"/

/**
 * Which version a page is: the hashed script a deploy's page loads, which
 * changes with every deploy. A page not built (on the developer's machine)
 * has none.
 */
export function builtScript(html: string): string | null {
  return BUILT_SCRIPT.exec(html)?.[1] ?? null
}

/** Kinds of field whose typing is worth keeping; ticks and buttons aren't. */
const NOT_TYPED = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'radio',
  'range',
  'reset',
  'submit',
])

const isTypedInto = (
  field: EventTarget | null,
): field is HTMLInputElement | HTMLTextAreaElement =>
  field instanceof HTMLTextAreaElement ||
  (field instanceof HTMLInputElement && !NOT_TYPED.has(field.type))

/** Whether a reload for this version was tried a short while ago. */
function triedLately(version: string): boolean {
  try {
    const [tried, at] = (sessionStorage.getItem(RELOADED_FOR_KEY) ?? '').split(
      ' ',
    )
    return tried === version && Date.now() - Number(at) < RETRY_AFTER_MS
  } catch {
    return true
  }
}

/**
 * Whether this page came from reloading itself into a new version, so it
 * isn't counted as a visit (review, 2026-12-14). Once only: a rider's own
 * reload after it still counts.
 */
export function cameFromUpdate(): boolean {
  try {
    const updated = sessionStorage.getItem(UPDATED_KEY) !== null
    sessionStorage.removeItem(UPDATED_KEY)
    return updated
  } catch {
    return false
  }
}

/** Loads the page again, from the server. */
export const reloadPage = () => location.reload()

/** Looks for a new version, and reloads into it when nobody's using the page. */
export function useAppUpdate({
  reload = reloadPage,
}: { reload?: () => void } = {}) {
  useEffect(() => {
    const running = builtScript(document.head.innerHTML)
    if (!running) return
    /** A newer version, once a look has found one. */
    let newer: string | null = null
    let touchedAt = Date.now()
    /** Whether it has been used since it last came back on screen. */
    let touchedSinceShown = false
    /** Fields typed into that may still hold something not yet saved. */
    const typed = new Set<HTMLInputElement | HTMLTextAreaElement>()

    /** A pane open (Moto, feedback, a sheet) or typing on the page. */
    const inUse = () => {
      if (document.querySelector('[role="dialog"]')) return true
      // Even emptied: that's a change too, until it's off the page.
      for (const field of typed) {
        if (field.isConnected) return true
        typed.delete(field)
      }
      return false
    }

    const update = () => {
      if (!newer || inUse() || triedLately(newer)) return
      try {
        sessionStorage.setItem(RELOADED_FOR_KEY, `${newer} ${Date.now()}`)
        sessionStorage.setItem(UPDATED_KEY, newer)
      } catch {
        // Without remembering, a page that came back old could loop.
        return
      }
      reload()
    }

    const look = async () => {
      try {
        const page = await fetch(FRESH_PAGE, { cache: 'no-store' })
        if (!page.ok) return
        const latest = builtScript(await page.text())
        if (latest && latest !== running) newer = latest
      } catch {
        // Offline or the site's away: look again next time.
      }
    }

    /** Back on screen: in only if they haven't started using it meanwhile. */
    const onShown = async () => {
      touchedSinceShown = false
      await look()
      if (!touchedSinceShown) update()
    }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') update()
      else void onShown()
    }
    // A page Safari kept and brings back with Back may not say it's visible.
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void onShown()
    }
    const onTouch = () => {
      touchedAt = Date.now()
      touchedSinceShown = true
    }
    const onInput = (event: Event) => {
      onTouch()
      if (isTypedInto(event.target)) typed.add(event.target)
    }
    const timer = setInterval(async () => {
      if (document.visibilityState !== 'visible') return
      await look()
      if (Date.now() - touchedAt >= IDLE_MS) update()
    }, CHECK_EVERY_MS)

    const touches = ['pointerdown', 'keydown', 'scroll'] as const
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pageshow', onPageShow)
    document.addEventListener('input', onInput, true)
    for (const touch of touches) {
      document.addEventListener(touch, onTouch, {
        capture: true,
        passive: true,
      })
    }
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pageshow', onPageShow)
      document.removeEventListener('input', onInput, true)
      for (const touch of touches) {
        document.removeEventListener(touch, onTouch, { capture: true })
      }
    }
  }, [reload])
}
