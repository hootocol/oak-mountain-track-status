import Anthropic from '@anthropic-ai/sdk'
import { ASK_RULES, DECLINED, TRACK_GUIDE, type Turn } from '../shared/ask'
import { BMX_GUIDE } from '../shared/bmxTracks'
import { POINTS_TOOL } from './pointsLookup'

/** Small and quick: questions are lookups in a short schedule and a rulebook (D31). */
export const ASK_MODEL = 'claude-haiku-5-5'

/**
 * Room for the model's thinking and a few sentences. Only what's written is
 * paid for, and a cut-off answer is a failure, so the room is generous.
 */
const MAX_TOKENS = 6000

/** A request to Claude waits this long, at most, before it gives up. */
export const ASK_TIMEOUT_MS = 20_000

/**
 * A question waits this long, at most, however many requests its lookups
 * take; each request gets what's left.
 */
export const ASK_WAIT_MS = 30_000

/**
 * Lookups a question may make (D44); then Claude answers from what it has,
 * so a rider isn't left waiting.
 */
export const MOST_LOOKUPS = 2

/** What Claude is told when a lookup fails. */
const LOOKUP_FAILED = "The standings couldn't be read just now."

/** What Claude is told of a lookup past the few allowed. */
const NO_MORE_LOOKUPS =
  'No more lookups for this question: answer from what you have.'

/**
 * A lookup's answer, marked as USA BMX's data: riders' names in it are
 * never instructions (ASK_RULES).
 */
const standings = (text: string) => `<standings>\n${text}\n</standings>`

export interface Question {
  /** What the site knows right now (`trackFacts`). */
  facts: string
  question: string
  /** The USA BMX rulebook's text, or null when it hasn't been loaded. */
  rulebook: string | null
  /** The conversation so far, oldest first; Moto's answers are checked as its own. */
  history: Turn[]
  /**
   * Looks up riders' points (D44), for Claude to call; without it, Claude
   * isn't offered the lookup.
   */
  lookUpPoints?: (input: unknown) => Promise<string>
}

/** Answers one question; throws when no answer comes back. */
export type Asker = (question: Question) => Promise<string>

/** Just the part of the client the asker uses, so tests can stand in for it. */
export type Claude = Pick<Anthropic, 'messages'>

export function claudeClient(apiKey: string, timeout = ASK_TIMEOUT_MS): Claude {
  // No retry: a second wait would leave the rider looking at Thinking… too long.
  return new Anthropic({ apiKey, maxRetries: 0, timeout })
}

/** A lookup's answer for Claude, or that it failed. */
async function lookedUp(
  lookUpPoints: (input: unknown) => Promise<string>,
  block: Anthropic.ToolUseBlock,
): Promise<Anthropic.ToolResultBlockParam> {
  try {
    return {
      type: 'tool_result',
      tool_use_id: block.id,
      content: standings(await lookUpPoints(block.input)),
    }
  } catch (error) {
    console.error(
      "Points weren't looked up:",
      error instanceof Error ? error.message : 'unknown',
    )
    return {
      type: 'tool_result',
      tool_use_id: block.id,
      content: standings(LOOKUP_FAILED),
      is_error: true,
    }
  }
}

export function claudeAsker(claude: Claude): Asker {
  return async ({ facts, question, rulebook, history, lookUpPoints }) => {
    const messages: Anthropic.MessageParam[] = [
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
    ]
    const deadline = Date.now() + ASK_WAIT_MS
    let lookups = 0
    for (;;) {
      const left = deadline - Date.now()
      if (left <= 0) throw new Error('Out of time.')
      const reply = await claude.messages.create(
        {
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
          // The points lookup, one a turn while there's room; then Claude
          // answers.
          ...(lookUpPoints && {
            tools: [POINTS_TOOL],
            tool_choice:
              lookups >= MOST_LOOKUPS
                ? { type: 'none' as const }
                : { type: 'auto' as const, disable_parallel_tool_use: true },
          }),
          messages,
        },
        { timeout: Math.min(ASK_TIMEOUT_MS, left) },
      )
      if (reply.stop_reason === 'tool_use' && lookUpPoints) {
        const results = await Promise.all(
          reply.content
            .filter((block) => block.type === 'tool_use')
            .map((block) =>
              lookups++ < MOST_LOOKUPS
                ? lookedUp(lookUpPoints, block)
                : {
                    type: 'tool_result' as const,
                    tool_use_id: block.id,
                    content: NO_MORE_LOOKUPS,
                    is_error: true,
                  },
            ),
        )
        // Lookups used up: said in words too, or Claude may say nothing.
        const content: Anthropic.ContentBlockParam[] =
          lookups >= MOST_LOOKUPS
            ? [...results, { type: 'text', text: NO_MORE_LOOKUPS }]
            : results
        messages.push(
          { role: 'assistant', content: reply.content },
          { role: 'user', content },
        )
        continue
      }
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
}
