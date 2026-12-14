import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { MotoBot } from './components/MotoBot'
import { navigate } from './navigation'
import {
  DECIDE_PX,
  EDGE_PX,
  SIDEWAYS,
  SLIDE_MS,
  isTaken,
  landsOn,
  swipeOffset,
} from './swipeTabs'

/** The side of the page a swipe past the first or last tab shows. */
type Edge = 'left' | 'right'

const reducedMotion = () =>
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

/**
 * The tab shown, `render`ed, which a swipe left or right slides to the next
 * or the one before (user, 2026-12-14; `swipeTabs.ts`). While a finger
 * slides it, the pages either side are drawn beside it, kept from taps and
 * screen readers; the one it lands on stays as drawn. Past the first or last
 * tab it slides halfway, over green, with Moto peeking out and waving.
 */
export function SwipePages({
  tabs,
  current,
  render,
}: {
  tabs: readonly string[]
  current: string
  render: (path: string) => ReactNode
}) {
  const deck = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  // The tab whose neighbors are drawn, while a finger slides it.
  const [sliding, setSliding] = useState<string | null>(null)
  const [edge, setEdge] = useState<Edge | null>(null)
  const at = tabs.indexOf(current)
  const before = at > 0 ? tabs[at - 1] : null
  const after = at >= 0 ? (tabs[at + 1] ?? null) : null

  // A new tab shows in place: the slide that brought it is done.
  useLayoutEffect(() => {
    const style = track.current?.style
    if (style) {
      style.transition = ''
      style.transform = ''
    }
  }, [current])

  useEffect(() => {
    const element = deck.current
    if (!element) return
    let start: { x: number; y: number; at: number } | null = null
    let sideways = false
    let dx = 0
    let settling: ReturnType<typeof setTimeout> | undefined
    const width = () => element.clientWidth || window.innerWidth
    const slide = (x: number, smoothly: boolean) => {
      const style = track.current?.style
      if (!style) return
      style.transition = smoothly ? `transform ${SLIDE_MS}ms ease-out` : 'none'
      style.transform = x === 0 ? '' : `translateX(${x}px)`
    }
    const settle = (x: number, then: () => void) => {
      const smoothly = !reducedMotion()
      slide(x, smoothly)
      settling = setTimeout(
        () => {
          settling = undefined
          then()
        },
        smoothly ? SLIDE_MS : 0,
      )
    }
    /** Nothing beside the page, nothing peeking. */
    const done = () => {
      setSliding(null)
      setEdge(null)
    }
    /** Stops following the finger, sliding back if the page moved. */
    const letGo = () => {
      const moved = start !== null && sideways
      start = null
      sideways = false
      if (moved) settle(0, done)
    }

    const onStart = (event: TouchEvent) => {
      // A second finger mid-slide: that's not a swipe.
      if (start && sideways) return letGo()
      const [touch] = event.touches
      sideways = false
      start =
        settling === undefined &&
        at >= 0 &&
        event.touches.length === 1 &&
        touch.clientX >= EDGE_PX &&
        touch.clientX <= window.innerWidth - EDGE_PX &&
        !isTaken(event.target)
          ? { x: touch.clientX, y: touch.clientY, at: Date.now() }
          : null
    }
    const onMove = (event: TouchEvent) => {
      const [touch] = event.touches
      if (!touch || event.touches.length > 1) return letGo()
      if (!start) return
      dx = touch.clientX - start.x
      const dy = touch.clientY - start.y
      if (!sideways) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < DECIDE_PX) return
        if (
          Math.abs(dx) < SIDEWAYS * Math.abs(dy) ||
          window.getSelection()?.toString()
        ) {
          start = null
          return
        }
        sideways = true
        // The pages beside it start level with the top of the screen.
        element.style.setProperty(
          '--swipe-top',
          `${Math.max(0, -element.getBoundingClientRect().top)}px`,
        )
        setSliding(current)
      }
      // Sideways now, so the page doesn't scroll up and down too.
      if (event.cancelable) event.preventDefault()
      const toward = dx < 0 ? after : before
      setEdge(toward ? null : dx < 0 ? 'right' : 'left')
      slide(swipeOffset(dx, toward !== null, width()), false)
    }
    const onEnd = () => {
      const from = start
      start = null
      if (!from || !sideways) return
      sideways = false
      const to = landsOn(tabs, current, dx, Date.now() - from.at, width())
      if (to) settle(dx < 0 ? -width() : width(), () => navigate(to))
      else settle(0, done)
    }
    const onCancel = letGo
    element.addEventListener('touchstart', onStart, { passive: true })
    // Not passive: a sideways slide stops the page scrolling.
    element.addEventListener('touchmove', onMove, { passive: false })
    element.addEventListener('touchend', onEnd, { passive: true })
    element.addEventListener('touchcancel', onCancel, { passive: true })
    return () => {
      clearTimeout(settling)
      // Landed, or moved on by a tap: nothing beside the next page shown.
      done()
      element.removeEventListener('touchstart', onStart)
      element.removeEventListener('touchmove', onMove)
      element.removeEventListener('touchend', onEnd)
      element.removeEventListener('touchcancel', onCancel)
    }
  }, [tabs, current, at, before, after])

  // Keyed by tab, so the one a slide lands on stays as it was drawn.
  const panes =
    sliding === current
      ? [
          { path: before, place: 'before' },
          { path: current, place: 'shown' },
          { path: after, place: 'after' },
        ]
      : [{ path: current, place: 'shown' }]
  const peeking = sliding === current ? edge : null

  return (
    <div
      ref={deck}
      className={peeking ? `swipe swipe--edge swipe--${peeking}` : 'swipe'}
    >
      <div ref={track} className="swipe__track">
        {peeking && (
          <div
            className={`swipe__moto swipe__moto--${peeking}`}
            aria-hidden="true"
          >
            <MotoBot />
          </div>
        )}
        {panes.map(
          ({ path, place }) =>
            path !== null && (
              <div
                key={path}
                className={`swipe__pane swipe__pane--${place}`}
                inert={place !== 'shown'}
                aria-hidden={place !== 'shown' || undefined}
              >
                {render(path)}
              </div>
            ),
        )}
      </div>
    </div>
  )
}
