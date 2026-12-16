import type { ReactNode } from 'react'

/**
 * A section that folds to its one-line header (user, 2026-12-16): the
 * admin page stays short, and a tap on the header opens it.
 */
export function Fold({
  summary,
  className,
  children,
}: {
  summary: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <details className={className ? `fold ${className}` : 'fold'}>
      <summary className="fold__summary">{summary}</summary>
      <div className="fold__body">{children}</div>
    </details>
  )
}
