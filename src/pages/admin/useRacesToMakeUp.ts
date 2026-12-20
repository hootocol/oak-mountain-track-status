import { useEffect, useState } from 'react'
import type { Race } from '../../../shared/track'
import { api } from '../../api'

/**
 * Postponed races not made up yet, past ones too (user, 2026-12-15), asked
 * again whenever the races change: postponing, a new date or a makeup can
 * add or settle one. Null until known, or if it couldn't be read: the
 * Races tab then shows only Coming up.
 */
export function useRacesToMakeUp(races: readonly Race[]): Race[] | null {
  const [owed, setOwed] = useState<Race[] | null>(null)
  const key = races
    .map((race) => `${race.date} ${race.state} ${race.postponedTo ?? ''}`)
    .join(';')
  useEffect(() => {
    let live = true
    api.racesToMakeUp().then(
      (reply) => live && setOwed(reply.races),
      () => live && setOwed(null),
    )
    return () => {
      live = false
    }
  }, [key])
  return owed
}
