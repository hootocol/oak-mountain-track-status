import { useEffect, useRef, useState } from 'react'
import type { WeatherCard } from '../../../shared/weatherCheck'
import { api } from '../../api'

export interface WeatherCheckState {
  check: WeatherCard | null
  failed: boolean
  /** Shows an answer at once, ahead of the next load. */
  setCheck: (change: (check: WeatherCard | null) => WeatherCard | null) => void
}

/**
 * The weather check (D32), loaded again whenever the status changes: it may
 * answer the question. Only the latest load counts, and none once unmounted.
 */
export function useWeatherCheck(
  changedAt: string | undefined,
): WeatherCheckState {
  const [check, setCheck] = useState<WeatherCard | null>(null)
  const [failed, setFailed] = useState(false)
  const asks = useRef(0)

  useEffect(() => {
    const mine = ++asks.current
    api.weatherCheck().then(
      (loaded) => {
        if (mine !== asks.current) return
        setCheck(loaded)
        setFailed(false)
      },
      () => mine === asks.current && setFailed(true),
    )
    // A count, not a node, so reading it as it is then is right.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    return () => void asks.current++
  }, [changedAt])

  return { check, failed, setCheck }
}
