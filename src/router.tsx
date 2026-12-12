import type { MouseEvent, ReactNode } from 'react'
import { navigate, usePath } from './navigation'

/** A link that changes page without reloading the site. */
export function Link({
  to,
  className,
  children,
}: {
  to: string
  className?: string
  children: ReactNode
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
