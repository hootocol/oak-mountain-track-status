import { useEffect, useRef, useState } from 'react'

/**
 * How often Moto's bubble comes round: each turn says something different,
 * so riders see more than the hi (user, 2026-12-13).
 */
export const MOTO_EVERY_MS = 10_000
/**
 * How often the alerts bubble comes round (D31): every 2 minutes, a whole
 * number of Moto's turns, so the two never fall together and the
 * alerts one is never skipped for Moto's.
 */
export const BUBBLE_EVERY_MS = 12 * MOTO_EVERY_MS
/** Moto's hi: a little after the page opens, for a few seconds. */
export const HI_FIRST_MS = 5_000
export const HI_SHOW_MS = 7_000
/**
 * The alerts invitation: about a minute after Moto's hi, just after one of
 * Moto's lines is put away, and up a few seconds longer.
 */
export const ALERTS_FIRST_MS = HI_FIRST_MS + 60_000 + HI_SHOW_MS + 1_000
export const ALERTS_SHOW_MS = 10_000

/** What holds the header's floor: while anything does, no other bubble shows. */
const floor = new Set<symbol>()
/** The bubble showing, if one is, and how to put it away. */
const showing = new Map<symbol, () => void>()

/**
 * Holds the floor while `holding`, as an open pane or Moto's hello does,
 * putting away any bubble already showing, so none is left over a pane.
 */
export function useFloor(holding: boolean) {
  useEffect(() => {
    if (!holding) return
    const me = Symbol()
    for (const putAway of [...showing.values()]) putAway()
    floor.add(me)
    return () => {
      floor.delete(me)
    }
  }, [holding])
}

interface Turns {
  /** From being unpaused to the first turn. */
  firstMs: number
  /** Between turns; BUBBLE_EVERY_MS unless said. */
  everyMs?: number
  showMs: number
  paused: boolean
}

/**
 * A bubble's turns (D31): `firstMs` after it's unpaused, for `showMs`, then
 * every `everyMs`. A turn is skipped while anything else holds the
 * floor or the page is out of sight; while showing, the bubble holds it.
 * While a turn shows, its number (1 for the first), else 0.
 */
export function useTurns({
  firstMs,
  everyMs = BUBBLE_EVERY_MS,
  showMs,
  paused,
}: Turns): number {
  const [shown, setShown] = useState(0)
  // Counted across pauses: a turn after the pane is closed isn't the first.
  const turns = useRef(0)
  // Taken at once on showing, so two turns falling together can't both show.
  const [me] = useState(() => Symbol())
  useEffect(() => {
    if (paused) return
    let hide: ReturnType<typeof setTimeout> | undefined
    let every: ReturnType<typeof setInterval> | undefined
    const done = () => {
      clearTimeout(hide)
      floor.delete(me)
      showing.delete(me)
      setShown(0)
    }
    const turn = () => {
      if (document.visibilityState !== 'visible' || floor.size > 0) return
      floor.add(me)
      showing.set(me, done)
      setShown(++turns.current)
      hide = setTimeout(done, showMs)
    }
    const first = setTimeout(() => {
      turn()
      every = setInterval(turn, everyMs)
    }, firstMs)
    return () => {
      clearTimeout(first)
      clearTimeout(hide)
      clearInterval(every)
      done()
    }
  }, [paused, firstMs, everyMs, showMs, me])
  return shown
}
