import { CLINIC_COACH } from '../../shared/races'
import { Path } from '../navigation'
import { Link } from '../router'
import { BikeIcon, FlagIcon, HelmetIcon } from './icons'

/** How a new rider starts: a free clinic, then the race that day (D19). */
export function NewRiders() {
  return (
    <section className="new-riders" aria-labelledby="new-riders-heading">
      <h2 id="new-riders-heading">New to BMX?</h2>
      <p>Come to a free clinic with {CLINIC_COACH}, then race the same day.</p>
      <ul className="perks">
        <li>
          <FlagIcon />
          Your first race is free
        </li>
        <li>
          <BikeIcon />
          Loaner bikes
        </li>
        <li>
          <HelmetIcon />
          Loaner helmets
        </li>
      </ul>
      <Link to={Path.SCHEDULE} className="button button--plate">
        See the clinic dates
      </Link>
    </section>
  )
}
