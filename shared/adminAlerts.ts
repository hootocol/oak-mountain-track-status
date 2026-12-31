import { ALERT_BODY_MAX, clipped, type Alert } from './alerts'
import type { WeatherQuestion } from './weatherCheck'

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

/** The afternoon look at tomorrow, when it will likely be closed. */
export function weatherAheadAlert(): AdminAlertText {
  return {
    title: 'Tomorrow may be wet',
    body: 'The weather says the track will likely be closed tomorrow.',
  }
}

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

/** New feedback: its start, cut short with "…" when long, never splitting a character. */
export function feedbackAlert(text: string): AdminAlertText {
  return {
    title: AdminAlertWords.FEEDBACK_TITLE,
    body: clipped(text, ALERT_BODY_MAX),
  }
}
