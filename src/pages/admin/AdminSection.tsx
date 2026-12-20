import { useId, useState, type ReactNode, type SyntheticEvent } from 'react'
import { SECTION_KEY_PREFIX, type AdminSectionId } from './sectionKey'

const ABOUT_THIS = 'About this'

const readOpen = (id: string): boolean | null => {
  try {
    const kept = localStorage.getItem(SECTION_KEY_PREFIX + id)
    return kept === null ? null : kept === '1'
  } catch {
    return null
  }
}

const keepOpen = (id: string, open: boolean) => {
  try {
    localStorage.setItem(SECTION_KEY_PREFIX + id, open ? '1' : '0')
  } catch {
    // No storage (a private window): it starts as it does by default.
  }
}

/**
 * A section of the admin page (user, 2026-12-20): a heading as the rider
 * page has them and a one-line summary, folded until tapped, so the whole
 * tab fits on about a screen and the operator opens what they need. Each
 * phone keeps which are open.
 */
export function AdminSection({
  id,
  title,
  summary,
  defaultOpen = false,
  className,
  children,
}: {
  /** What this phone remembers it by. */
  id: AdminSectionId
  title: ReactNode
  /** What it says while closed, in a line. */
  summary?: ReactNode
  defaultOpen?: boolean
  className?: string
  children: ReactNode
}) {
  const headingId = useId()
  const [open, setOpen] = useState(() => readOpen(id) ?? defaultOpen)
  const toggled = (event: SyntheticEvent<HTMLDetailsElement>) => {
    const now = event.currentTarget.open
    if (now === open) return
    setOpen(now)
    keepOpen(id, now)
  }
  // A region named by its heading, as before it folded, so it's still a
  // landmark to find.
  return (
    <section
      className={`admin-card admin-section${className ? ` ${className}` : ''}`}
      aria-labelledby={headingId}
    >
      <details open={open} onToggle={toggled}>
        <summary className="admin-section__head">
          <span className="admin-section__words">
            <h2 id={headingId} className="admin-section__title">
              {title}
            </h2>
            {/* Open, the section says it all itself. */}
            {summary && !open && (
              <span className="admin-section__summary">{summary}</span>
            )}
          </span>
        </summary>
        <div className="admin-section__body">{children}</div>
      </details>
    </section>
  )
}

/**
 * A long explanation, one tap away (user, 2026-12-20): the controls come
 * first, and the why is there when it's wanted.
 */
export function AboutThis({ children }: { children: ReactNode }) {
  return (
    <details className="about-this">
      <summary className="about-this__toggle">{ABOUT_THIS}</summary>
      <div className="about-this__text">{children}</div>
    </details>
  )
}
