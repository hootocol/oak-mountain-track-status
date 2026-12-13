import { DIRECTION_STEPS, TRACK_WHERE } from '../../shared/place'
import { DIRECTIONS, MAP } from '../directions'

/** How to get to the track (D8). */
export function FindTrackPage() {
  return (
    <div className="page">
      <h1>Finding the track</h1>
      <p>{TRACK_WHERE}</p>
      <a className="button button--big" href={DIRECTIONS}>
        Get directions
      </a>
      <section className="panel" aria-labelledby="directions">
        <h2 id="directions">From I-65</h2>
        <ol className="steps" aria-label="Directions">
          {DIRECTION_STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>
      <iframe
        className="map"
        title="Map of the track in Oak Mountain State Park"
        src={MAP}
        loading="lazy"
        referrerPolicy="no-referrer-when-downgrade"
      />
    </div>
  )
}
