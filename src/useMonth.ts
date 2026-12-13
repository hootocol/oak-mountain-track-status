import { useState } from 'react'
import { formatMonth } from '../shared/trackTime'

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const pad = (n: number) => String(n).padStart(2, '0')

/** A month of a calendar, starting at today's, one step at a time. */
export function useMonth(today: string) {
  const [year, setYear] = useState(Number(today.slice(0, 4)))
  const [month, setMonth] = useState(Number(today.slice(5, 7)))
  const first = new Date(Date.UTC(year, month - 1, 1))
  const firstDate = `${year}-${pad(month)}-01`
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()

  const step = (by: number) => {
    const next = new Date(Date.UTC(year, month - 1 + by, 1))
    setYear(next.getUTCFullYear())
    setMonth(next.getUTCMonth() + 1)
  }

  return {
    year,
    month,
    /** `'December 2026'`. */
    title: formatMonth(firstDate),
    isThisMonth: `${year}-${pad(month)}` === today.slice(0, 7),
    /** The month's dates, after a blank for each weekday before the 1st. */
    cells: [
      ...Array<null>(first.getUTCDay()).fill(null),
      ...Array.from(
        { length: days },
        (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`,
      ),
    ] as (string | null)[],
    step,
  }
}

export type Month = ReturnType<typeof useMonth>
