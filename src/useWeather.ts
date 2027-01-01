import { useEffect, useState } from 'react'
import { readMeasured } from '../shared/measuredRain'
import { RAIN_MEMORY_PATH, readRemembered } from '../shared/rainMemory'
import { readWeather, weatherUrl, type Weather } from '../shared/weather'
import { readWeatherServiceRun } from '../shared/weatherService'

export type WeatherState = Weather | 'loading' | 'unavailable'

/** Phones keep pages open for days; past this, the weather is fetched again. */
const STALE_MS = 30 * 60 * 1000

/**
 * The weather at the track, fetched when the page opens and again when it
 * comes back into view after a while, with what the site remembers of recent
 * forecast runs (user, 2026-12-13) and the Weather Service's forecast for
 * the hours ahead (user, 2027-01-01). A failed check keeps what's showing;
 * without what's remembered, the forecast alone.
 */
export function useWeather(): WeatherState {
  const [weather, setWeather] = useState<WeatherState>('loading')
  useEffect(() => {
    let live = true
    // When the weather last arrived; a failed check leaves it, so the next
    // look tries again.
    let fetchedAt = Date.now()
    const load = () => {
      const json = (url: string) =>
        fetch(url)
          .then((response) => (response.ok ? response.json() : null))
          .catch(() => null)
      Promise.all([json(weatherUrl()), json(RAIN_MEMORY_PATH)]).then(
        ([reply, remembered]) => {
          if (!live) return
          const next = readWeather(
            reply,
            readRemembered(remembered?.memory),
            readMeasured(remembered?.measured),
            readWeatherServiceRun(remembered?.weatherService),
          )
          if (next) fetchedAt = Date.now()
          // A failed check keeps the weather already showing.
          setWeather(
            (shown) =>
              next ?? (typeof shown === 'object' ? shown : 'unavailable'),
          )
        },
      )
    }
    load()
    const onShow = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - fetchedAt > STALE_MS
      ) {
        load()
      }
    }
    document.addEventListener('visibilitychange', onShow)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [])
  return weather
}
