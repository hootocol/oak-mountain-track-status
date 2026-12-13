import { useEffect, useState } from 'react'

/** How long Moto faces one way before turning again (user, 2026-12-13). */
export const TURN_AFTER_MS = { MIN: 1_500, MAX: 5_000 } as const

const LESS_MOTION = '(prefers-reduced-motion: reduce)'

/**
 * Which way to face next, from full left (-1) to full right (1) in fifths:
 * from facing aside, back to the front about half the time.
 */
function nextTurn(turn: number): number {
  const r = Math.random()
  if (turn !== 0 && r < 0.5) return 0
  return Math.round((r * 2 - 1) * 5) / 5
}

/**
 * Moto turning side to side now and then, as if alive (user, 2026-12-13):
 * which way it faces, for its `--turn`. Still for a rider whose phone asks
 * for less motion.
 */
export function useAlive(): number {
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    if (window.matchMedia?.(LESS_MOTION).matches) return
    let facing = 0
    let next: ReturnType<typeof setTimeout>
    const wait = () => {
      const ms =
        TURN_AFTER_MS.MIN +
        Math.random() * (TURN_AFTER_MS.MAX - TURN_AFTER_MS.MIN)
      next = setTimeout(() => {
        facing = nextTurn(facing)
        setTurn(facing)
        wait()
      }, ms)
    }
    wait()
    return () => clearTimeout(next)
  }, [])
  return turn
}
