import { FAST_MINUTES, type MotoLimits } from '../../../shared/motoUse'

/** The Questions tab's Moto today card (user, 2026-12-15). */
export const MotoTodayWords = {
  HEADING: 'Moto today',
  FAILED: "Couldn't load who used Moto today.",
  NOBODY: 'Nobody has asked Moto today.',
  RIDER: 'Looks like a rider',
  NO_VISITS: 'No site visits today from that phone and network',
  LOADING: 'Loading…',
  NOT_KEPT: "Their questions weren't kept.",
  ALL_FROM_SITE: 'All sent by a browser on the site',
  site: (asks: number, limit: number) => `${asks} of ${limit} answers today`,
  each: (limit: number) => `Each person can ask ${limit} a day.`,
  person: (asks: number, limit: number) => `${asks} of ${limit}`,
  pace: (most: number) => `At most ${most} in any ${FAST_MINUTES} minutes`,
  visits: (n: number) => `Opened the site ${n} ${n === 1 ? 'time' : 'times'}`,
  outside: (n: number) => `${n} sent without the site header a browser adds`,
  RAISE: 'Change the limits',
  SITE_LIMIT: 'Answers a day, whole site',
  EACH_LIMIT: 'Answers a day, each person',
  SAVE_RAISE: 'Raise for today',
  CANCEL: 'Cancel',
  BACK: 'Back to the usual',
  raised: (usual: MotoLimits) =>
    `Raised for today: back to ${usual.site} and ${usual.visitor} each at midnight.`,
  FROM_NOW_ON: 'Keep these from now on, not just today',
  SAVE_FROM_NOW_ON: 'Save from now on',
  most: (most: MotoLimits) =>
    `At most ${most.site} for the site and ${most.visitor} each.`,
} as const
