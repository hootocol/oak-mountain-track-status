import { CLINIC_COACH } from '../../shared/clinics'
import { FIRST_RACE_FREE, LOANERS, RIDER_GEAR } from '../../shared/races'
import { CLINIC_DATES } from '../navigation'
import { Link } from '../router'
import { BikeIcon, FlagIcon } from './icons'

/** How a new rider starts: a free clinic, then the race that day (D19). */
export function NewRiders() {
  return (
    <section className="new-riders" aria-labelledby="new-riders-heading">
      <h2 id="new-riders-heading">New to BMX?</h2>
      <p>Come to a free clinic with {CLINIC_COACH}, then race the same day.</p>
      <ul className="perks">
        <li>
          <FlagIcon />
          {FIRST_RACE_FREE}
        </li>
        <li>
          <BikeIcon />
          {LOANERS}
        </li>
      </ul>
      <p className="new-riders__gear">{RIDER_GEAR}</p>
      <Link to={CLINIC_DATES} className="button button--plate">
        See the clinic dates
      </Link>
    </section>
  )
}
