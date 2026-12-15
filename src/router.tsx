import type { MouseEvent, ReactNode } from 'react'
import { navigate, usePath } from './navigation'

/** A link that changes page without reloading the site. */
export function Link({
  to,
  className,
  children,
  onFollow,
}: {
  to: string
  className?: string
  children: ReactNode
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
      aria-current={path === to ? 'page' : undefined}
    >
      {children}
    </a>
  )
}
