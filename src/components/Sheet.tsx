import {
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { reducedMotion } from '../reducedMotion'
import { fitToView } from './fitToView'
import { CloseIcon } from './icons'
import { lockPage } from './lockPage'
import { SheetWords } from './sheetWords'
import { inertBehind } from './inertBehind'

/** How far the handle must be dragged down to close the sheet. */
export const DRAG_CLOSE_PX = 80

/** How long the sheet takes to slide away once let go past DRAG_CLOSE_PX. */
const DRAG_AWAY_MS = 180

/** A point on the screen, in CSS pixels from its top left. */
export type RevealFrom = { x: number; y: number }

/**
 * A panel over the page, from the bottom of a phone's screen. It sits outside
 * the page, and everything else on the screen is inert while it's open, so
 * neither Tab nor a screen reader can wander behind it. Escape closes it.
 * Given `revealFrom`, it spreads out in a circle from that point, such as
 * the button that opened it, dropping from the top, or rising from the
 * bottom when the point is low on the screen. A pane from the bottom slides
 * up, with a bar at its top to drag it down and close it (user, 2026-12-14,
 * 2026-12-15); Close and Escape still do, so the bar is only for the finger.
 */
export function Sheet({
  heading,
  subheading,
  badge,
  action,
  returnFocus,
  revealFrom,
  onClose,
  children,
}: {
  heading: string
  subheading?: string
  /** Shown beside the heading, such as a race's date plate. */
  badge?: ReactNode
  /** A button of the pane's own, beside Close, such as New conversation. */
  action?: ReactNode
  /** Where the focus goes on closing if what opened it is gone or unfocused. */
  returnFocus?: RefObject<HTMLElement | null>
  revealFrom?: RevealFrom
  onClose: () => void
  children: ReactNode
}) {
  const headingId = useId()
  const subheadingId = useId()
  const close = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  // Where a drag of the handle started, and how far down it is now.
  const drag = useRef<{ from: number; down: number } | null>(null)
  // The latest onClose, so a new one each render doesn't reopen the sheet.
  const onCloseRef = useRef(onClose)
  const returnFocusRef = useRef(returnFocus)
  useEffect(() => {
    onCloseRef.current = onClose
    returnFocusRef.current = returnFocus
  })

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const putBack = inertBehind(sheet.current)
    const unfit = sheet.current ? fitToView(sheet.current) : () => {}
    const unlock = lockPage()
    // Without scrolling: a pane may open already scrolled to its end.
    close.current?.focus({ preventScroll: true })
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      unfit()
      unlock()
      putBack()
      // Read on closing on purpose: the element to fall back to as it is then.
      // Safari doesn't focus a button it taps, leaving the page's body.
      const back =
        opener?.isConnected && opener !== document.body
          ? opener
          : // oxlint-disable-next-line react-hooks/exhaustive-deps
            returnFocusRef.current?.current
      back?.focus()
    }
  }, [])

  function grab(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture?.(event.pointerId)
    drag.current = { from: event.clientY, down: 0 }
    panel.current?.classList.add('sheet__panel--dragging')
  }

  function pull(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current || !panel.current) return
    drag.current.down = Math.max(0, event.clientY - drag.current.from)
    panel.current.style.transform = `translateY(${drag.current.down}px)`
  }

  function letGo() {
    const down = drag.current?.down ?? 0
    drag.current = null
    const pane = panel.current
    if (!pane) return
    pane.classList.remove('sheet__panel--dragging')
    if (down < DRAG_CLOSE_PX) {
      pane.style.transform = ''
      return
    }
    pane.style.transform = 'translateY(100%)'
    setTimeout(() => onCloseRef.current(), reducedMotion() ? 0 : DRAG_AWAY_MS)
  }

  // From low on the screen, as Moto in the corner, a revealed sheet rises
  // instead of dropping from the top.
  const rise = revealFrom !== undefined && revealFrom.y > window.innerHeight / 2
  const fromBottom = revealFrom === undefined || rise

  return createPortal(
    <div
      className={[
        'sheet',
        revealFrom && 'sheet--reveal',
        rise && 'sheet--rise',
        fromBottom && 'sheet--bottom',
      ]
        .filter(Boolean)
        .join(' ')}
      style={
        revealFrom &&
        ({
          '--reveal-x': `${revealFrom.x}px`,
          '--reveal-y': `${revealFrom.y}px`,
        } as CSSProperties)
      }
      ref={sheet}
    >
      <div className="sheet__scrim" onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        className="sheet__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        aria-describedby={subheading ? subheadingId : undefined}
      >
        {fromBottom && (
          <div
            className="sheet__handle"
            aria-hidden="true"
            onPointerDown={grab}
            onPointerMove={pull}
            onPointerUp={letGo}
            onPointerCancel={letGo}
          >
            <span />
          </div>
        )}
        <div className="sheet__head">
          {badge}
          <div className="sheet__title">
            <h2 id={headingId}>{heading}</h2>
            {subheading && (
              <p id={subheadingId} className="sheet__date">
                {subheading}
              </p>
            )}
          </div>
          {action}
          <button
            ref={close}
            type="button"
            className="sheet__close"
            aria-label={SheetWords.CLOSE}
            title={SheetWords.CLOSE}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
