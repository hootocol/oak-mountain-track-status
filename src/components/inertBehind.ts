/**
 * Makes everything on the page but `front` unreachable (inert) while a sheet
 * or a question is open over it. Gives what puts it back.
 */
export function inertBehind(front: HTMLElement | null): () => void {
  const behind = [...document.body.children].filter(
    (el): el is HTMLElement =>
      el instanceof HTMLElement && el !== front && !el.hasAttribute('inert'),
  )
  for (const el of behind) el.setAttribute('inert', '')
  return () => {
    for (const el of behind) el.removeAttribute('inert')
  }
}
