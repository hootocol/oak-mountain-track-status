import { useEffect, useId, useRef, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { inertBehind } from './inertBehind'

/**
 * "Are you sure?" before something riders feel, such as cancelling or
 * removing a race (user, 2026-12-15). The safe answer is the one ready to
 * tap; Escape or a tap outside is the safe answer too, and closes only the
 * question, not the sheet under it. Focus goes back to `returnFocus`, the
 * button that asked: Safari doesn't focus a button it taps.
 */
export function ConfirmDialog({
  title,
  body,
  yes,
  no,
  onYes,
  onNo,
  returnFocus,
}: {
  title: string
  body: string
  yes: string
  no: string
  onYes: () => void
  onNo: () => void
  returnFocus: RefObject<HTMLElement | null>
}) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const keep = useRef<HTMLButtonElement>(null)

  // The latest onNo, so a new one each render doesn't redo the effect.
  const onNoRef = useRef(onNo)
  useEffect(() => {
    onNoRef.current = onNo
  })

  useEffect(() => {
    const back = returnFocus.current
    const putBack = inertBehind(box.current)
    keep.current?.focus()
    // On the document, ahead of the sheet's own Escape (which would close
    // it), and wherever focus is, even nowhere after a click on the words.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopImmediatePropagation()
      onNoRef.current()
    }
    document.addEventListener('keydown', onKey, { capture: true })
    return () => {
      document.removeEventListener('keydown', onKey, { capture: true })
      putBack()
      if (back?.isConnected) back.focus()
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return createPortal(
    <div ref={box} className="confirm">
      <div className="confirm__scrim" aria-hidden="true" onClick={onNo} />
      <div
        className="confirm__box"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-body`}
      >
        <h2 id={`${id}-title`} className="confirm__title">
          {title}
        </h2>
        <p id={`${id}-body`} className="confirm__body">
          {body}
        </p>
        <div className="confirm__actions">
          <button
            type="button"
            className="button button--danger"
            onClick={onYes}
          >
            {yes}
          </button>
          <button
            ref={keep}
            type="button"
            className="button button--quiet"
            onClick={onNo}
          >
            {no}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
