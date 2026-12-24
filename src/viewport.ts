/** Past this, the page is zoomed in, not just drawn at full size. */
const ZOOMED = 1.01

/** Whether the page is pinched in, so what's in view is part of it. */
export const zoomedIn = (): boolean =>
  (window.visualViewport?.scale ?? 1) > ZOOMED

/** What brings up a phone's keyboard: a box to type in. */
const TYPED_IN =
  'textarea, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="range"]):not([type="color"]):not([type="file"])'

/**
 * Whether `element` is a box to type in, which brings up a keyboard. Not
 * every form control: a swipe keeps off those too (`isTaken`), ticks and
 * lists among them.
 */
export const typesIn = (element: EventTarget | null): boolean =>
  element instanceof Element && element.matches(TYPED_IN)
