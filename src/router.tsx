import type { MouseEvent, ReactNode } from 'react'
import { navigate, usePath } from './navigation'

/** A link that changes page without reloading the site. */
export function Link({
  to,
  className,
  children,
  label,
  onFollow,
}: {
  to: string
  className?: string
  children: ReactNode
  /** Its name when read aloud, where the words shown say less. */
  label?: string
  /** Called once it has changed the page, as when a pane should close. */
  onFollow?: () => void
}) {
  const path = usePath()
  const onClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.button !== 0
    ) {
      return
    }
    event.preventDefault()
    navigate(to)
    onFollow?.()
  }
  return (
    <a
      href={to}
      className={className}
      onClick={onClick}
      aria-label={label}
      aria-current={path === to ? 'page' : undefined}
    >
      {children}
    </a>
  )
}
