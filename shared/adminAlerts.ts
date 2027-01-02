import {
  ALERT_BODY_MAX,
  ALERT_TITLE_MAX,
  clipped,
  fitting,
  type Alert,
} from './alerts'
import { ChanceCause, OpenChance, type DayChance } from './trackDrying'
import { formatShortDate } from './trackTime'
import type { WeatherQuestion } from './weatherCheck'
import { WetNoticeWords, type WetNotice } from './wetNotice'

/** What an admin alert says; where it opens is the sender's. */
export type AdminAlertText = Pick<Alert, 'title' | 'body'>

/** The admin's alerts' words, in one place to keep them short (ALERT_TITLE_MAX). */
export const AdminAlertWords = {
  BLINK: {
    title: 'Blink needs you to sign in again',
    body: 'The track photos stopped. Sign in to Blink again on the Today tab.',
  },
  FEEDBACK_TITLE: 'New feedback about the site',
} as const satisfies Record<string, AdminAlertText | string>

/** The morning weather check (D29), when the weather and the status disagree. */
export function weatherTodayAlert(question: WeatherQuestion): AdminAlertText {
  return question === 'close'
    ? {
        title: 'The track may be wet today',
        body: "It isn't marked closed for wet. Close it?",
      }
    : {
        title: 'The track may be dry today',
        body: "It's marked closed for wet. Reopen it?",
      }
}

/**
 * The noon look at tomorrow, when it will likely be closed or could go
 * either way (user, 2027-01-02: the gate is locked by hand, the day before,
 * so the operator needs to know by early afternoon), saying why in a few
 * words and whether tomorrow will barely dry; null when there's nothing to
 * warn of: likely open, or only rain the site didn't get.
 */
export function weatherAheadAlert(
  tomorrow: DayChance,
  barelyDries: boolean,
): AdminAlertText | null {
  const closed = tomorrow.chance === OpenChance.LIKELY_CLOSED
  if (
    !closed &&
    (tomorrow.chance !== OpenChance.UNSURE ||
      tomorrow.cause === ChanceCause.UNKNOWN)
  )
    return null
  const why = `${tomorrow.brief}${barelyDries ? ', drying slowly' : ''}`
  return {
    title: closed ? 'Tomorrow may be wet' : 'Tomorrow could go either way',
    body: clipped(
      `${closed ? 'Likely closed' : 'Could go either way'} tomorrow: ${why}.`,
      ALERT_BODY_MAX,
    ),
  }
}

/**
 * To the operator when riders are first told the track may be wet (user,
 * 2027-01-02), so the gate can be locked, or the status set to take the
 * notice down.
 */
export const wetNoticeAlert = (notice: WetNotice): AdminAlertText => ({
  title: 'Riders are told the track may be wet',
  body: `${WetNoticeWords.fell(notice)} Close it, or set it Open again.`,
})

export const motoPersonAlert = (
  mine: number,
  limit: number,
): AdminAlertText => ({
  title: 'Someone is near their Moto limit',
  body: `One person has asked ${mine} of their ${limit} questions today.`,
})

export const motoSiteAlert = (used: number, limit: number): AdminAlertText => ({
  title: "Moto is near today's limit",
  body: `${used} of today's ${limit} answers are used.`,
})

/**
 * To a race lead, when someone on their race's crew drops out in the last
 * week (user, 2026-12-31): unticks it, or can't make it. `left` is who's
 * still counted. A long name is cut short, never the date.
 */
export function dropOutAlert(
  name: string,
  date: string,
  left: number,
): AdminAlertText {
  return {
    title: fitting(
      ALERT_TITLE_MAX,
      name,
      (shown) => `${shown} can't help ${formatShortDate(date)}`,
    ),
    body:
      left === 0
        ? 'Nobody left on your crew. Tap to see the race.'
        : `${left} left on your crew. Tap to see who's coming.`,
  }
}

/** How far off a race is, in a sentence: "4 days off", "tomorrow". */
const howFarOff = (days: number) =>
  days === 0 ? 'today' : days === 1 ? 'tomorrow' : `${days} days off`

/** To admins, when a race `daysOff` days away has no race lead (NO_LEAD_ALERT). */
export const noLeadAlert = (date: string, daysOff: number): AdminAlertText => ({
  title: `No race lead for ${formatShortDate(date)}`,
  body: `The race is ${howFarOff(daysOff)}. Tap to pick a lead or ask one to.`,
})

/** New feedback: its start, cut short with "…" when long, never splitting a character. */
export function feedbackAlert(text: string): AdminAlertText {
  return {
    title: AdminAlertWords.FEEDBACK_TITLE,
    body: clipped(text, ALERT_BODY_MAX),
  }
}
