import { addDays } from '../../shared/trackTime'
import type { WeatherState } from '../useWeather'
import { WEATHER_CREDIT } from '../weather'

const weekday = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'short',
})

function dayName(date: string, today: string): string {
  if (date === today) return 'Today'
  if (date === addDays(today, 1)) return 'Tomorrow'
  return weekday.format(new Date(`${date}T00:00:00Z`))
}

function rainLine(inches: number): string {
  return inches === 0
    ? 'No rain in the last 24 hours'
    : `${inches.toFixed(2)} in of rain in the last 24 hours`
}

export function WeatherPanel({
  weather,
  today,
}: {
  weather: WeatherState
  today: string
}) {
  return (
    <section className="panel weather" aria-labelledby="weather-heading">
      <h2 id="weather-heading">Weather at the track</h2>
      {weather === 'loading' && <p className="muted">Checking the weather…</p>}
      {weather === 'unavailable' && (
        <p className="muted">The weather isn't available right now.</p>
      )}
      {typeof weather === 'object' && (
        <>
          <div className="weather__now">
            <p className="weather__temp">{weather.now.temperature}°</p>
            <div>
              <p className="weather__label">{weather.now.label}</p>
              <p className="muted">Wind {weather.now.windMph} mph</p>
            </div>
          </div>
          {weather.rainLast24h !== null && (
            <p className="weather__rain">{rainLine(weather.rainLast24h)}</p>
          )}
          <ol className="forecast" aria-label="Forecast">
            {weather.days.map((day) => (
              <li key={day.date} className="forecast__day">
                <span className="forecast__name">
                  {dayName(day.date, today)}
                </span>
                <span className="forecast__label">{day.label}</span>
                <span className="forecast__temps">
                  {day.high}° <span className="muted">/ {day.low}°</span>
                </span>
                <span className="forecast__rain">
                  {day.rainChance === null ? '' : `${day.rainChance}% rain`}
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
