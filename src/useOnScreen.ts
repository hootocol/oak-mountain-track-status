import { useEffect, useState } from 'react'

/**
 * All of it, near enough: a browser's rounding can keep a whole element just
 * short of 1.
 */
const ALL = 0.99

/**
 * Since when, on the page's clock (`performance.now()`), all of an element
 * has been on screen, above anything fixed at the bottom that covers the
 * page (`coveredBelow`, measured when it starts watching), as the site's tab
 * bar does; null while it isn't. Where the browser can't tell, it counts as
 * on screen from when it's first asked, so what depends on it still shows.
 */
export function useOnScreen(
  element: Element | null,
  coveredBelow: () => number = () => 0,
): number | null {
  const [since, setSince] = useState<number | null>(() =>
    typeof IntersectionObserver === 'undefined' ? performance.now() : null,
  )
  useEffect(() => {
    if (!element || typeof IntersectionObserver === 'undefined') return
    const watch = new IntersectionObserver(
      (entries) => {
        const last = entries[entries.length - 1]
        if (!last) return
        // On screen at all (isIntersecting) isn't enough: how much of it is.
        // Still on screen keeps the time it came on.
        setSince((was) =>
          last.intersectionRatio < ALL ? null : (was ?? performance.now()),
        )
      },
      { rootMargin: `0px 0px -${coveredBelow()}px 0px`, threshold: [0, ALL] },
    )
    watch.observe(element)
    return () => watch.disconnect()
    // Measured once per element, when it starts watching: a phone turned
    // or a keyboard up then can leave it off by the tab bar's height.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [element])
  return since
}
