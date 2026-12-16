/**
 * Fits a speech bubble to its words (user, 2026-12-16). A box whose text
 * wraps stays as wide as it's allowed, leaving a gap after the words, and
 * CSS can't shrink it to the widest line; so the words are measured, as laid
 * out (a bubble drawn smaller as it pops in measures smaller), and the box is
 * set to them and its padding.
 */
export function snugWidth(bubble: HTMLElement) {
  // Its own width again, so the words wrap as they would.
  bubble.style.width = ''
  const words = document.createRange()
  words.selectNodeContents(bubble)
  if (typeof words.getBoundingClientRect !== 'function') return
  const drawn = bubble.getBoundingClientRect().width
  const scale = drawn > 0 ? bubble.offsetWidth / drawn : 1
  const { paddingLeft, paddingRight } = getComputedStyle(bubble)
  const padding =
    (parseFloat(paddingLeft) || 0) + (parseFloat(paddingRight) || 0)
  const width = words.getBoundingClientRect().width * scale
  if (width > 0) bubble.style.width = `${Math.ceil(width + padding)}px`
}
