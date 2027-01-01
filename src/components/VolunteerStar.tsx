import { Path } from '../navigation'
import { Link } from '../router'
import { isSignedUp } from '../volunteerKey'

/**
 * The star's words: asking for help, or, on a phone already on the list,
 * its races (user, 2026-12-31).
 */
export const StarWords = {
  ASK: {
    big: 'Volunteer',
    small: 'Help run races',
    label: 'Volunteer: help run races',
  },
  MINE: {
    big: 'My races',
    small: 'See or change',
    label: "My races: see or change where you're helping",
  },
} as const

/** An 18-point starburst on a 110 by 110 square. */
const BURST = Array.from({ length: 36 }, (_, i) => {
  const r = i % 2 === 0 ? 54 : 45
  const a = (Math.PI * i) / 18 - Math.PI / 2
  return `${(55 + r * Math.cos(a)).toFixed(1)},${(55 + r * Math.sin(a)).toFixed(1)}`
}).join(' ')

/**
 * A loud yellow star beside the status, asking for volunteers (user,
 * 2026-12-31: "it needs to be toward the top and it needs to grab
 * attention"). It nudges a few times as the page opens, then rests.
 */
export function VolunteerStar() {
  const words = isSignedUp() ? StarWords.MINE : StarWords.ASK
  return (
    <Link to={Path.VOLUNTEER} className="volunteer-star" label={words.label}>
      <svg viewBox="0 0 110 110" aria-hidden="true">
        <polygon points={BURST} />
      </svg>
      <span className="volunteer-star__words">
        <span className="volunteer-star__big">{words.big}</span>
        <span className="volunteer-star__small">{words.small}</span>
      </span>
    </Link>
  )
}
