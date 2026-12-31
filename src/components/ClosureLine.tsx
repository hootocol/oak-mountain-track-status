import { closureLength, closureSpan, type Closure } from '../../shared/closures'
import { CLOSURE_REASON } from '../../shared/track'

/** A closure's reason as a pill, in the riders' log and the admin's. */
export function ClosureReason({ closure }: { closure: Closure }) {
  return (
    <span
      className={`closure-line__reason closure-line__reason--${closure.reason}`}
    >
      {CLOSURE_REASON[closure.reason]}
    </span>
  )
}

/** How long a closure ran, or "Still closed" in the wet color. */
export function ClosureLength({ closure }: { closure: Closure }) {
  return (
    <span
      className={`closure-line__length${closure.to === null ? ' closure-line__length--now' : ''}`}
    >
      {closureLength(closure)}
    </span>
  )
}

/** One closure in a line (user, 2026-12-30): its reason, when it ran and how long. */
export function ClosureLine({ closure }: { closure: Closure }) {
  return (
    <li className="closure-line">
      <ClosureReason closure={closure} />
      <span className="closure-line__when">{closureSpan(closure)}</span>
      <ClosureLength closure={closure} />
    </li>
  )
}
