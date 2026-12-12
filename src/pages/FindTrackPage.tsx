import { TRACK_LOCATION } from '../../shared/place'

const POINT = `${TRACK_LOCATION.latitude},${TRACK_LOCATION.longitude}`
const DIRECTIONS = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(POINT)}`
const MAP = `https://maps.google.com/maps?q=${POINT}&z=14&output=embed`

/** How to get to the track (D8). */
export function FindTrackPage() {
  return (
    <div className="page">
      <h1>Finding the track</h1>
      <p>
        The track is inside Oak Mountain State Park in Pelham. It's open
        whenever the park is, unless we've closed it.
      </p>
      <a className="button button--big" href={DIRECTIONS}>
        Get directions
      </a>
      <section className="panel" aria-labelledby="directions">
        <h2 id="directions">From I-65</h2>
        <ol className="steps" aria-label="Directions">
          <li>
            Take the Highway 119 exit and follow the signs to Oak Mountain State
            Park.
          </li>
          <li>
            Inside the park, turn onto Tranquility Road, about 4.8 miles from
            the main gate.
          </li>
          <li>Follow Tranquility Road around to the track.</li>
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
