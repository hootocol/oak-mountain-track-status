/** Within this of the end, a pane counts as scrolled to its end. */
const AT_END_PX = 48

/** The nearest box around an element that scrolls, such as Moto's pane. */
export function scrollerOf(shown: Element | null): HTMLElement | null {
  for (let at = shown?.parentElement; at; at = at.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at
  }
  return null
}

/** Whether a pane is scrolled to its end, or near enough. */
export const atEnd = (pane: HTMLElement) =>
  pane.scrollHeight - pane.scrollTop - pane.clientHeight <= AT_END_PX
