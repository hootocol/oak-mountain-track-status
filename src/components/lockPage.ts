/**
 * The page held still behind an open pane (user, 2026-12-17): on a phone a
 * swipe had scrolled the page behind Moto. The CSS pins it, on a phone only.
 */

/** On the page's root while it's held. */
export const LOCKED_CLASS = 'page-locked'
/** Where the page was scrolled to, for the CSS to keep it there. */
const LOCKED_TOP = '--locked-top'

/** Panes open now: the page is held until the last one closes. */
let held = 0
let scrolledTo = 0

/** Holds the page still; returns the call that lets it go. */
export function lockPage(): () => void {
  const root = document.documentElement
  if (held++ === 0) {
    scrolledTo = window.scrollY
    root.style.setProperty(LOCKED_TOP, `${-scrolledTo}px`)
    root.classList.add(LOCKED_CLASS)
  }
  let letGo = false
  return () => {
    if (letGo) return
    letGo = true
    if (--held > 0) return
    root.classList.remove(LOCKED_CLASS)
    root.style.removeProperty(LOCKED_TOP)
    // Pinned, the page scrolled to its top: back where it was. A wide screen
    // doesn't pin it, so it never moved.
    if (window.scrollY !== scrolledTo)
      window.scrollTo({ top: scrolledTo, behavior: 'instant' })
  }
}
