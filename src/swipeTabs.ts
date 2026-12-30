/**
 * Swiping left and right moves between the bottom bar's tabs, on the rider
 * pages and the admin pages (user, 2026-12-14). On phones only: it listens
 * for touches, which a desktop mouse doesn't make. The page slides with the
 * finger, showing the page it goes to beside it; at the first or last tab
 * it slides halfway, showing Moto peeking out from behind it (user,
 * 2026-12-14). `SwipePages` draws it.
 */

import { zoomedIn } from './viewport'

/** A quick flick goes at least this far, sideways, to count. */
export const SWIPE_MIN_PX = 60
/** A slower drag goes this share of the page's width to count. */
export const COMMIT_SHARE = 0.3
/** A flick is let go within this long of the touch. */
export const FLICK_MS = 300
/** How long the page takes to slide the rest of the way, or back. */
export const SLIDE_MS = 220
/** Touches this close to the screen's sides are the phone's back and forward. */
export const EDGE_PX = 32
/** A finger moves this far before it's known whether it's a swipe or a scroll. */
export const DECIDE_PX = 10
/** A swipe goes at least this much more sideways than up or down. */
export const SIDEWAYS = 2
/** At the first or last tab, the page moves this share of the finger's way… */
const EDGE_PULL = 0.6
/** …and at most this share of its width. */
const EDGE_SHARE = 0.5

/**
 * How far the page slides for a finger `dx` along: with the finger when
 * there's a page that way (`canGo`); otherwise less, and at most halfway.
 */
export function swipeOffset(dx: number, canGo: boolean, width: number) {
  if (canGo) return dx
  return Math.sign(dx) * Math.min(Math.abs(dx) * EDGE_PULL, width * EDGE_SHARE)
}

/**
 * The tab a swipe `dx` along, let go `ms` after the touch, lands on: the next
 * on a swipe left, the one before on a swipe right, once it goes far enough
 * or is a quick flick; null for none.
 */
export function landsOn(
  tabs: readonly string[],
  current: string,
  dx: number,
  ms: number,
  width: number,
): string | null {
  const far =
    Math.abs(dx) >= COMMIT_SHARE * width ||
    (Math.abs(dx) >= SWIPE_MIN_PX && ms <= FLICK_MS)
  const at = tabs.indexOf(current)
  if (!far || at < 0) return null
  return tabs[at + (dx < 0 ? 1 : -1)] ?? null
}

/**
 * Marks something whose sideways swipes are its own, not the page's: the
 * closure calendar's months (user, 2026-12-30).
 */
export const OWN_SWIPE = { 'data-own-swipe': '' } as const

/**
 * Whether a touch on `target` belongs to something else: typing, sideways
 * scrolling, something that swipes on its own, an open sheet (its dimmed
 * backdrop too), or looking across a zoomed-in page.
 */
export function isTaken(target: EventTarget | null): boolean {
  if (document.querySelector('[aria-modal="true"]')) return true
  // Zoomed in, a drag looks across the page.
  if (zoomedIn()) return true
  if (!(target instanceof Element)) return false
  if (
    target.closest(
      'input, textarea, select, [contenteditable], [data-own-swipe]',
    )
  )
    return true
  for (let at: Element | null = target; at; at = at.parentElement) {
    const { overflowX } = getComputedStyle(at)
    if (
      (overflowX === 'auto' || overflowX === 'scroll') &&
      at.scrollWidth > at.clientWidth
    )
      return true
  }
  return false
}
