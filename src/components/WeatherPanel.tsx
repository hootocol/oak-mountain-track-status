import type { WeatherState } from '../useWeather'
import { WEATHER_CREDIT } from '../../shared/weather'
import { SkyIcon } from './icons'

const weekday = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'short',
})

function dayName(date: string, today: string): string {
  if (date === today) return 'Today'
  return weekday.format(new Date(`${date}T00:00:00Z`))
}

function rainLine(inches: number): string {
  return inches === 0
    ? 'No rain in the last 24 hours'
    : `${inches.toFixed(2)} in of rain in the last 24 hours`
}

/** The weather's heading, which the corner picture takes a tap to. */
export const WEATHER_HEADING_ID = 'weather-heading'

export function WeatherPanel({
  weather,
  today,
}: {
  weather: WeatherState
  today: string
}) {
  return (
    <section className="panel weather" aria-labelledby={WEATHER_HEADING_ID}>
      <h2 id={WEATHER_HEADING_ID} tabIndex={-1}>
        Weather at the track
      </h2>
      {weather === 'loading' && <p className="muted">Checking the weather…</p>}
      {weather === 'unavailable' && (
        <p className="muted">The weather isn't available right now.</p>
      )}
      {typeof weather === 'object' && (
        <>
          <div className="weather__now">
            <p className="weather__temp">{weather.now.temperature}°</p>
            <div>
              <p className="weather__label">
                {weather.now.label}, wind {weather.now.windMph} mph
              </p>
              {weather.rainLast24h !== null && (
                <p className="muted">{rainLine(weather.rainLast24h)}</p>
              )}
            </div>
          </div>
          <ol className="forecast" aria-label="Forecast">
            {weather.days.map((day) => (
              <li key={day.date} className="forecast__day">
                <span className="forecast__name">
                  {dayName(day.date, today)}
                </span>
                <SkyIcon sky={day.sky} />
                <span className="sr-only">{day.label}</span>
                <span className="forecast__temps">
                  {day.high}° <span className="muted">/ {day.low}°</span>
                </span>
                <span className="forecast__rain">
                  {day.rainChance === null ? '' : `${day.rainChance}%`}
                  {day.rainChance !== null && (
                    <span className="sr-only"> chance of rain</span>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
      <p className="credit">
        <a href={WEATHER_CREDIT.url}>{WEATHER_CREDIT.text}</a>
      </p>
    </section>
  )
}
