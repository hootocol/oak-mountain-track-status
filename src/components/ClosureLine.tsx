import type { ReactNode } from 'react'
import { closureSpan, type Closure } from '../../shared/closures'
import { CLOSURE_REASON } from '../../shared/track'
import { formatDuration } from '../../shared/trackTime'

/**
 * One closure in a line (user, 2026-12-30): its reason, when it ran and how
 * long, with anything the admin page adds under it.
 */
export function ClosureLine({
  closure,
  children,
}: {
  closure: Closure
  children?: ReactNode
}) {
  return (
    <li className="closure-line">
      <span
        className={`closure-line__reason closure-line__reason--${closure.reason}`}
      >
        {CLOSURE_REASON[closure.reason]}
      </span>
      <span className="closure-line__when">{closureSpan(closure)}</span>
      <span
        className={`closure-line__length${closure.to === null ? ' closure-line__length--now' : ''}`}
      >
        {closure.to === null
          ? 'Still closed'
          : formatDuration(closure.from, closure.to)}
      </span>
      {children}
    </li>
  )
}
