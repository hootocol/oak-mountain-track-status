import { useEffect, useState } from 'react'
import { readWeather, weatherUrl, type Weather } from '../shared/weather'

export type WeatherState = Weather | 'loading' | 'unavailable'

/** Phones keep pages open for days; past this, the weather is fetched again. */
const STALE_MS = 30 * 60 * 1000

/**
 * The weather at the track, fetched when the page opens and again when it
 * comes back into view after a while. A failed check keeps what's showing.
 */
export function useWeather(): WeatherState {
  const [weather, setWeather] = useState<WeatherState>('loading')
  useEffect(() => {
    let live = true
    // When the weather last arrived; a failed check leaves it, so the next
    // look tries again.
    let fetchedAt = Date.now()
    const load = () => {
      fetch(weatherUrl())
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null)
        .then((reply) => {
          if (!live) return
          const next = readWeather(reply)
          if (next) fetchedAt = Date.now()
          // A failed check keeps the weather already showing.
          setWeather(
            (shown) =>
              next ?? (typeof shown === 'object' ? shown : 'unavailable'),
          )
        })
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
