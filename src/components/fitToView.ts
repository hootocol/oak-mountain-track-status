/** Past this, the page is zoomed in, not shrunk by a keyboard. */
const ZOOMED = 1.01

/** On the layer while it's fitted above a keyboard. */
export const TYPING_CLASS = 'sheet--typing'

/** What brings up a phone's keyboard: a box to type in. */
const TYPED_IN =
  'textarea, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="range"]):not([type="color"]):not([type="file"])'

const typesIn = (element: EventTarget | null): boolean =>
  element instanceof Element && element.matches(TYPED_IN)

/**
 * Keeps a full-screen layer over just what's in view while something in it
 * is being typed: an iPhone's keyboard shrinks the view and scrolls it past
 * the bottom of a layer set to the whole screen, showing the page behind
 * (user, 2026-12-17). Sets `--view-top` and `--view-height` for the layer's
 * CSS, and TYPING_CLASS. With nothing being typed, or zoomed in, it leaves
 * them unset, so the layer stays the whole screen: a phone can say less is
 * in view than is with no keyboard up, which left the screen white below a
 * pane (user, 2026-12-18). Returns the undo.
 */
export function fitToView(layer: HTMLElement): () => void {
  const view = window.visualViewport
  if (!view) return () => {}
  let typing =
    typesIn(document.activeElement) && layer.contains(document.activeElement)
  const whole = () => {
    layer.style.removeProperty('--view-top')
    layer.style.removeProperty('--view-height')
    layer.classList.remove(TYPING_CLASS)
  }
  const fit = () => {
    if (!typing || view.scale > ZOOMED) return whole()
    layer.style.setProperty('--view-top', `${view.offsetTop}px`)
    layer.style.setProperty('--view-height', `${view.height}px`)
    layer.classList.add(TYPING_CLASS)
  }
  const focused = (event: FocusEvent) => {
    typing = typesIn(event.target)
    fit()
  }
  // Left for somewhere else: still typing only if that's a box in the layer.
  const left = (event: FocusEvent) => {
    typing =
      typesIn(event.relatedTarget) &&
      layer.contains(event.relatedTarget as Node)
    fit()
  }
  fit()
  layer.addEventListener('focusin', focused)
  layer.addEventListener('focusout', left)
  view.addEventListener('resize', fit)
  view.addEventListener('scroll', fit)
  return () => {
    layer.removeEventListener('focusin', focused)
    layer.removeEventListener('focusout', left)
    view.removeEventListener('resize', fit)
    view.removeEventListener('scroll', fit)
  }
}
