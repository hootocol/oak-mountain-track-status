import {
  LONG_SPAN_DAYS,
  MAX_HOURS,
  nearFrom,
  racesNear,
} from '../shared/racesNear'
import type { Lookup } from './ask'

/**
 * Moto's look at the tracks and races within a drive of a town (user,
 * 2026-12-16): it picked them from memory, and left out tracks well inside
 * the drive, so the site measures.
 */
const NEAR_TOOL = {
  name: 'find_races_near',
  description: `Finds every USA BMX track within a drive of a town, nearest first, each with its races in the dates asked: Oak Mountain's own schedule, USA BMX's event list and the Gold Cup qualifiers; then the nationals within the drive. Use it for every question about tracks or races within a drive or distance of a place, near where someone is going or staying, or on a trip, from Oak Mountain itself too (Pelham, AL): never pick tracks from memory.
Give place as the town and state, and its latitude and longitude as you know them. Give hours as the longest drive asked; for miles, divide by 60; for "near" or "nearby" with no drive given, 3.
Give from and to for the dates asked, in the coming year (a month: its first and last days; a weekend: its Saturday and Sunday), or leave them out for the next month. Over more than ${LONG_SPAN_DAYS} days it gives multi-point races only.
Answer from it: give the tracks with races that fit the question, and the ones with nothing posted only briefly. Where it says the site doesn't have a track's races, say so rather than that there are none.`,
  input_schema: {
    type: 'object' as const,
    properties: {
      place: {
        type: 'string',
        description: 'The town the drive is from, with its state.',
      },
      latitude: { type: 'number', description: "The town's latitude." },
      longitude: { type: 'number', description: "The town's longitude." },
      hours: {
        type: 'number',
        exclusiveMinimum: 0,
        maximum: MAX_HOURS,
        description: 'The longest drive, in hours.',
      },
      from: { type: 'string', description: 'The first date, YYYY-MM-DD.' },
      to: { type: 'string', description: 'The last date, YYYY-MM-DD.' },
    },
    required: ['place', 'latitude', 'longitude', 'hours'],
    additionalProperties: false,
  },
}

/** The lookup, as Moto is offered it; its run is the route's. */
export const NEAR_LOOKUP = {
  tool: NEAR_TOOL,
  tag: 'races_near',
  failed: "The tracks and races couldn't be found just now.",
} satisfies Omit<Lookup, 'run'>

/** The site's answer to what Moto asked, or what's wrong with the ask. */
export async function lookUpRacesNear(
  input: unknown,
  today: string,
  known: Parameters<typeof racesNear>[1],
): Promise<string> {
  const near = nearFrom(input, today)
  return typeof near === 'string' ? near : racesNear(near, known)
}
