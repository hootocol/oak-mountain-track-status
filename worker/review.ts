import { ReviewRole, type ReviewTurn } from '../shared/forecastReview'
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

const REVIEW_RULES = `You help the operator of Oak Mountain BMX, a dirt BMX track in Alabama, improve the Track forecast: rules that say each day whether the track is likely open, could go either way, or likely closed because it's wet. You get the rules as they are and a log of recent days: the weather, what the forecast said, what happened (the status the operator set), and the operator's notes.

Suggest specific changes to the rules: a number to change (from what to what), or something new to take into account, like sunshine, wind or humidity, which the rules leave out today. For each suggestion, name the days in the log that support it and say what it would have changed on those days, and any day it would have made wrong.

The operator's notes come from someone standing at the track: weigh them heavily. A day where the forecast and what happened disagree, with no note, may just be a day nobody set the status. Don't build a change on one day alone unless the operator asks you to: say how many days back each suggestion, and when there are too few, say so and say what to watch for instead.

You can't change anything yourself. The operator approves a suggestion and passes it on to be made, so make each one clear enough to act on. Write for a phone, in under 300 words: plain words, short paragraphs or a short list, no code, no tables. Today isn't over: what happened today so far may only be yesterday's status carried over. Answer what the operator asks, and keep to the forecast.`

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
