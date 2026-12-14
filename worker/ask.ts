import Anthropic from '@anthropic-ai/sdk'
import { ASK_RULES, DECLINED, TRACK_GUIDE, type Turn } from '../shared/ask'
import { BMX_GUIDE } from '../shared/bmxTracks'

/** Small and quick: questions are lookups in a short schedule and a rulebook (D31). */
export const ASK_MODEL = 'claude-haiku-5-5'

/**
 * Room for the model's thinking and a few sentences. Only what's written is
 * paid for, and a cut-off answer is a failure, so the room is generous.
 */
const MAX_TOKENS = 6000

/** A question waits this long for Claude, at most, before it gives up. */
export const ASK_TIMEOUT_MS = 20_000

export interface Question {
  /** What the site knows right now (`trackFacts`). */
  facts: string
  question: string
  /** The USA BMX rulebook's text, or null when it hasn't been loaded. */
  rulebook: string | null
  /** The conversation so far, oldest first; Moto's answers are checked as its own. */
  history: Turn[]
}

/** Answers one question; throws when no answer comes back. */
export type Asker = (question: Question) => Promise<string>

/** Just the part of the client the asker uses, so tests can stand in for it. */
export type Claude = Pick<Anthropic, 'messages'>

export function claudeClient(apiKey: string, timeout = ASK_TIMEOUT_MS): Claude {
  // No retry: a second wait would leave the rider looking at Thinking… too long.
  return new Anthropic({ apiKey, maxRetries: 0, timeout })
}

export function claudeAsker(claude: Claude): Asker {
  return async ({ facts, question, rulebook, history }) => {
    const reply = await claude.messages.create({
      model: ASK_MODEL,
      max_tokens: MAX_TOKENS,
      output_config: { effort: 'low' },
      // The same for every question, so it's cached: a question within five
      // minutes of the last reads it at a tenth of the price.
      system: [
        {
          type: 'text',
          text: [
            ASK_RULES,
            `<track_guide>\n${TRACK_GUIDE}\n</track_guide>`,
            `<other_tracks_and_nationals>\n${BMX_GUIDE}\n</other_tracks_and_nationals>`,
            rulebook === null
              ? "The rulebook isn't loaded. For rules questions, point to usabmx.com."
              : `<usa_bmx_rulebook>\n${rulebook}\n</usa_bmx_rulebook>`,
          ].join('\n\n'),
          cache_control: { type: 'ephemeral' },
        },
      ],
      messages: [
        ...history.flatMap((turn) => [
          {
            role: 'user' as const,
            content: `<question>\n${turn.question}\n</question>`,
          },
          { role: 'assistant' as const, content: turn.answer },
        ]),
        {
          role: 'user',
          content: `<track_facts>\n${facts}\n</track_facts>\n\n<question>\n${question}\n</question>`,
        },
      ],
    })
    if (reply.stop_reason === 'refusal') return DECLINED
    // Cut off part way: better no answer than half of one.
    if (reply.stop_reason === 'max_tokens') throw new Error('Answer cut off.')
    const answer = reply.content
      .flatMap((block) => (block.type === 'text' ? [block.text] : []))
      .join('')
      .trim()
    if (answer === '') throw new Error(`No answer (${reply.stop_reason}).`)
    return answer
  }
}
