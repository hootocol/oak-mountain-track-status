import {
  CHANGES_HEADING,
  NO_CHANGES,
  ReviewRole,
  type ReviewTurn,
} from '../shared/forecastReview'
import { ASK_MODEL, type Claude } from './ask'

/**
 * Suggestions for the Track forecast's rules (user, 2026-12-14), from the
 * same model as Moto: the operator reads them and approves any change.
 */

/** A review reads a lot and thinks it through: longer than a question waits. */
export const REVIEW_TIMEOUT_MS = 90_000
const MAX_TOKENS = 8000

export interface Review {
  /** The rules as they are (`RULES_IN_WORDS`). */
  rules: string
  /** The days, a line each (`reviewDaysText`). */
  days: string
  /** The conversation so far: empty to start, else ending on the operator. */
  turns: ReviewTurn[]
}

/** Claude's next turn; throws when none comes back. */
export type Reviewer = (review: Review) => Promise<string>

const REVIEW_RULES = `You help the operator of Oak Mountain BMX, a dirt BMX track in Alabama, improve the Track forecast: rules that say each day whether the track is likely open, could go either way, or likely closed because it's wet. You get the rules as they are and a log of recent days: the weather, what the forecast said, what happened (the status the operator set), and the operator's notes. Days the track was closed for track work are left out: they say nothing about the weather.

Suggest specific changes to the rules: a number to change (from what to what), or something new to take into account, like sunshine, wind or humidity, which the rules leave out today. For each suggestion, name the days in the log that support it and say what it would have changed on those days, and any day it would have made wrong.

The operator's notes come from someone standing at the track: weigh them heavily. A day where the forecast and what happened disagree, with no note, may just be a day nobody set the status. Don't suggest a change on one day alone: say how many days back each suggestion, and when there are too few, say so and say what to watch for instead.

The operator decides. When they ask for a change, it goes on the list, even against your advice and however few days back it: say your concern once, briefly, in your answer, and never refuse, stall or ask them to wait. If their words leave a detail open (a number, which days), pick the plainest reading, put it on the list, and say what you picked so they can correct it.

End every answer with a line "${CHANGES_HEADING}", then the whole list of changes to the rules as it stands now, one per line starting "- ": each exact enough to build without the conversation, saying the rule before and after, with the numbers. It's the running list the page shows under the conversation, and the operator deploys it when it looks right, so write it out whole every time, not just what's new. Put on it only what the operator has asked for or agreed to, not your own suggestions until they say yes; take off what they turn down. If there's nothing on it, the line after the heading is "- ${NO_CHANGES}"

Write for a phone, in under 300 words before the list: plain words, short paragraphs or a short list, no code, no tables. Today isn't over: what happened today so far may only be yesterday's status carried over. Answer what the operator asks, and keep to the forecast.`

export function claudeReviewer(claude: Claude): Reviewer {
  return async ({ rules, days, turns }) => {
    const reply = await claude.messages.create({
      model: ASK_MODEL,
      max_tokens: MAX_TOKENS,
      output_config: { effort: 'medium' },
      system: REVIEW_RULES,
      messages: [
        {
          role: 'user',
          // The same for each turn of a conversation, so it's cached.
          content: [
            {
              type: 'text',
              text: `<rules>\n${rules}\n</rules>\n\n<days>\n${days}\n</days>\n\nReview the forecast against these days and suggest changes to its rules.`,
              cache_control: { type: 'ephemeral' },
            },
          ],
        },
        ...turns.map((turn) => ({
          role:
            turn.role === ReviewRole.REVIEWER
              ? ('assistant' as const)
              : ('user' as const),
          content: turn.text,
        })),
      ],
    })
    if (reply.stop_reason === 'max_tokens') throw new Error('Review cut off.')
    const text = reply.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('')
      .trim()
    if (text === '') throw new Error(`No review (${reply.stop_reason}).`)
    return text
  }
}
