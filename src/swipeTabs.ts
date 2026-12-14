import { useEffect } from 'react'
import { navigate } from './navigation'

/**
 * Swiping left and right moves between the bottom bar's tabs, on the rider
 * pages and the admin pages (user, 2026-12-14). On phones only: it listens
 * for touches, which a desktop mouse doesn't make.
 */

/** How far a swipe goes, sideways, to count. */
export const SWIPE_MIN_PX = 60
/** Touches this close to the screen's sides are the phone's back and forward. */
export const EDGE_PX = 32
/** A swipe goes at least this much more sideways than up or down. */
const SIDEWAYS = 2

/**
 * The tab a swipe of `dx` by `dy` goes to from `current` among `tabs`: the
 * next on a swipe left, the one before on a swipe right; null for none.
 */
export function swipedTo(
  tabs: readonly string[],
  current: string,
  dx: number,
  dy: number,
): string | null {
  if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < SIDEWAYS * Math.abs(dy))
    return null
  const at = tabs.indexOf(current)
  if (at < 0) return null
  return tabs[at + (dx < 0 ? 1 : -1)] ?? null
}

/** More than this, and the page is zoomed in: a drag looks across it. */
const ZOOMED = 1.01

/**
 * Whether a touch on `target` belongs to something else: typing, sideways
 * scrolling, an open sheet (its dimmed backdrop too), or looking across a
 * zoomed-in page.
 */
function isTaken(target: EventTarget | null): boolean {
  if (document.querySelector('[aria-modal="true"]')) return true
  if ((window.visualViewport?.scale ?? 1) > ZOOMED) return true
  if (!(target instanceof Element)) return false
  if (target.closest('input, textarea, select, [contenteditable]')) return true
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

/** Moves between `tabs` on a swipe, while the calling page is shown. */
export function useSwipeTabs(tabs: readonly string[], current: string) {
  useEffect(() => {
    let start: { x: number; y: number } | null = null
    const onStart = (event: TouchEvent) => {
      const [touch] = event.touches
      start =
        event.touches.length === 1 &&
        touch.clientX >= EDGE_PX &&
        touch.clientX <= window.innerWidth - EDGE_PX &&
        !isTaken(event.target)
          ? { x: touch.clientX, y: touch.clientY }
          : null
    }
    const onEnd = (event: TouchEvent) => {
      const [touch] = event.changedTouches
      const from = start
      start = null
      if (!from || !touch || window.getSelection()?.toString()) return
      const to = swipedTo(
        tabs,
        current,
        touch.clientX - from.x,
        touch.clientY - from.y,
      )
      if (to) navigate(to)
    }
    const onCancel = () => {
      start = null
    }
    document.addEventListener('touchstart', onStart, { passive: true })
    document.addEventListener('touchend', onEnd, { passive: true })
    document.addEventListener('touchcancel', onCancel, { passive: true })
    return () => {
      document.removeEventListener('touchstart', onStart)
      document.removeEventListener('touchend', onEnd)
      document.removeEventListener('touchcancel', onCancel)
    }
  }, [tabs, current])
}
