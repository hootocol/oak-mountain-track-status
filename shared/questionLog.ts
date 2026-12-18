import { ADMIN_API } from './adminApp'
import { PEOPLE } from './contact'

/**
 * Moto's questions are kept this long for the admin page, then deleted
 * (user, 2026-12-13): riders are mostly kids (COPPA).
 */
export const QUESTION_KEEP_DAYS = 30

/** Where the admin page reads them. */
export const QUESTIONS_PATH = `${ADMIN_API}/questions`

const EMAIL = /[^\s@]+@[^\s@]+\.[A-Za-z]{2,}/g
/** 10 digits (with a +1 or 1 or not), or 7, with or without the usual separators. */
const PHONE =
  /(?<!\d)(?:\+?1[ .\-–]?)?(?:\(\d{3}\)[ .\-–]?|\d{3}[ .\-–]?)?\d{3}[ .\-–]?\d{4}(?!\d)/g

/** The numbers on the site's Contact section, which Moto gives out. */
const TRACK_PHONES = new Set(PEOPLE.map((person) => person.phone))

/** A question or answer without phone numbers or emails, but the track's own. */
export function scrubPersonal(text: string): string {
  return text
    .replace(EMAIL, '[email]')
    .replace(PHONE, (found) => (TRACK_PHONES.has(found) ? found : '[phone]'))
}

/** A question as the admin page shows it. */
export interface AskedQuestion {
  /** To the minute only, UTC: `2026-12-19T15:00Z`. */
  askedAt: string
  question: string
  /** Null when Moto couldn't answer. */
  answer: string | null
}

/** How many were asked each day (track dates), newest first. */
export interface QuestionDay {
  date: string
  asked: number
}

/** The most questions the admin page shows; the counts are of them all. */
export const QUESTIONS_SHOWN = 500

export interface QuestionLog {
  days: QuestionDay[]
  /** Newest first, at most QUESTIONS_SHOWN. */
  questions: AskedQuestion[]
}
