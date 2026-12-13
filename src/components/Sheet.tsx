import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'

/**
 * A panel over the page, from the bottom of a phone's screen. It sits outside
 * the page, and everything else on the screen is inert while it's open, so
 * neither Tab nor a screen reader can wander behind it. Escape closes it.
 */
export function Sheet({
  heading,
  subheading,
  badge,
  returnFocus,
  onClose,
  children,
}: {
  heading: string
  subheading?: string
  /** Shown beside the heading, such as a race's date plate. */
  badge?: ReactNode
  /** Where the focus goes on closing if what opened the sheet is gone. */
  returnFocus?: RefObject<HTMLElement | null>
  onClose: () => void
  children: ReactNode
}) {
  const headingId = useId()
  const subheadingId = useId()
  const close = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  // The latest onClose, so a new one each render doesn't reopen the sheet.
  const onCloseRef = useRef(onClose)
  const returnFocusRef = useRef(returnFocus)
  useEffect(() => {
    onCloseRef.current = onClose
    returnFocusRef.current = returnFocus
  })

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const behind = [...document.body.children].filter(
      (el): el is HTMLElement =>
        el instanceof HTMLElement &&
        el !== sheet.current &&
        !el.hasAttribute('inert'),
    )
    for (const el of behind) el.setAttribute('inert', '')
    close.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      for (const el of behind) el.removeAttribute('inert')
      // Read on closing on purpose: the element to fall back to as it is then.
      const back = opener?.isConnected
        ? opener
        : // oxlint-disable-next-line react-hooks/exhaustive-deps
          returnFocusRef.current?.current
      back?.focus()
    }
  }, [])

  return createPortal(
    <div className="sheet" ref={sheet}>
      <div className="sheet__scrim" onClick={onClose} aria-hidden="true" />
      <div
        className="sheet__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        aria-describedby={subheading ? subheadingId : undefined}
      >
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
          <button
            ref={close}
            type="button"
            className="sheet__close"
            onClick={onClose}
          >
            Close
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
