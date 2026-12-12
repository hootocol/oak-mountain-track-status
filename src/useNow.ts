import { useEffect, useState } from 'react'

const MINUTE = 60 * 1000

/** The time, kept current to the minute, so "today" turns over at midnight. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), MINUTE)
    return () => clearInterval(timer)
  }, [])
  return now
}
