/** Past this, the page is zoomed in, not shrunk by a keyboard. */
const ZOOMED = 1.01

/**
 * Keeps a full-screen layer over just what's in view: an iPhone's keyboard
 * shrinks the view and scrolls it past the bottom of a layer set to the
 * whole screen, showing the page behind (user, 2026-12-17). Sets
 * `--view-top` and `--view-height` for the layer's CSS, leaving them unset
 * while zoomed in, so the layer stays the whole screen. Returns the undo.
 */
export function fitToView(layer: HTMLElement): () => void {
  const view = window.visualViewport
  if (!view) return () => {}
  const fit = () => {
    if (view.scale > ZOOMED) {
      layer.style.removeProperty('--view-top')
      layer.style.removeProperty('--view-height')
      return
    }
    layer.style.setProperty('--view-top', `${view.offsetTop}px`)
    layer.style.setProperty('--view-height', `${view.height}px`)
  }
  fit()
  view.addEventListener('resize', fit)
  view.addEventListener('scroll', fit)
  return () => {
    view.removeEventListener('resize', fit)
    view.removeEventListener('scroll', fit)
  }
}
