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

/**
 * Moto's moves, now and then, in a random order (user, 2026-12-14: "more
 * varied and random", and "every now and then... hop up and down a few
 * times"). Each is an animation in moto.css, on `.moto[data-move]`.
 */
export const MotoMove = {
  WAVE: 'wave',
  WAVE_LEFT: 'wave-left',
  CHEER: 'cheer',
  HOP: 'hop',
  TILT: 'tilt',
  WIGGLE: 'wiggle',
} as const
export type MotoMove = (typeof MotoMove)[keyof typeof MotoMove]

const MOVES = Object.values(MotoMove)

/** How long each move takes: its animation's length in moto.css. */
export const MOVE_MS: Record<MotoMove, number> = {
  [MotoMove.WAVE]: 1_800,
  [MotoMove.WAVE_LEFT]: 1_800,
  [MotoMove.CHEER]: 1_600,
  [MotoMove.HOP]: 1_500,
  [MotoMove.TILT]: 1_600,
  [MotoMove.WIGGLE]: 900,
}

/** How long Moto rests between moves. */
export const MOVE_AFTER_MS = { MIN: 3_000, MAX: 9_000 } as const

/** A move at random, never the one just made. */
export function nextMove(last: MotoMove | null, r: number): MotoMove {
  const choices = MOVES.filter((move) => move !== last)
  return choices[Math.min(Math.floor(r * choices.length), choices.length - 1)]
}

/**
 * The move Moto is making, if any: one now and then, resting between
 * (user, 2026-12-14). None for a rider whose phone asks for less motion.
 */
export function useMove(): MotoMove | null {
  const [move, setMove] = useState<MotoMove | null>(null)
  useEffect(() => {
    if (window.matchMedia?.(LESS_MOTION).matches) return
    let last: MotoMove | null = null
    let next: ReturnType<typeof setTimeout>
    const rest = () => {
      const ms =
        MOVE_AFTER_MS.MIN +
        Math.random() * (MOVE_AFTER_MS.MAX - MOVE_AFTER_MS.MIN)
      next = setTimeout(() => {
        const making = nextMove(last, Math.random())
        last = making
        setMove(making)
        next = setTimeout(() => {
          setMove(null)
          rest()
        }, MOVE_MS[making])
      }, ms)
    }
    rest()
    return () => clearTimeout(next)
  }, [])
  return move
}
