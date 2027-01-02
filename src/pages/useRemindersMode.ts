import { useEffect, useState } from 'react'
import { AlertsMode, remindersNow } from '../pushAlerts'

/**
 * What this phone can do about a volunteer's reminders, given whether the
 * site has them on; null until known, and while the season is loading.
 */
export function useRemindersMode(on: boolean | null) {
  const [mode, setMode] = useState<AlertsMode | null>(null)
  useEffect(() => {
    if (on === null) return
    let live = true
    remindersNow(on).then(
      (state) => live && setMode(state.mode),
      () => live && setMode(AlertsMode.HIDDEN),
    )
    return () => {
      live = false
    }
  }, [on])
  return [mode, setMode] as const
}
