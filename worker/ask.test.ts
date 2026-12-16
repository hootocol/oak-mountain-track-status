import type Anthropic from '@anthropic-ai/sdk'
import { describe, expect, it, vi } from 'vitest'
import { ASK_RULES, DECLINED, TRACK_GUIDE } from '../shared/ask'
import { BMX_GUIDE } from '../shared/bmxTracks'
import {
  ASK_MODEL,
  ASK_TIMEOUT_MS,
  claudeAsker,
  claudeClient,
  ASK_WAIT_MS,
  MOST_LOOKUPS,
  type Question,
} from './ask'
import { POINTS_TOOL } from './pointsLookup'

const QUESTION: Question = {
  facts: 'Races from today on:\n- Saturday, December 19, 2026',
  question: "When's the next race?",
  rulebook: 'II. Membership. Every rider needs a membership.',
  history: [],
}

function fakeClaude(reply: Partial<Anthropic.Message>) {
  const create = vi.fn(async () => ({
    stop_reason: 'end_turn',
    content: [],
    ...reply,
  }))
  return { create, asker: claudeAsker({ messages: { create } } as never) }
}

const text = (t: string) =>
  ({ type: 'text', text: t, citations: null }) as const

describe('asking Claude', () => {
  it('sends the rules, guide and rulebook as one cached part, then the facts and question', async () => {
    const { create, asker } = fakeClaude({ content: [text('Saturday.')] })
    await asker(QUESTION)
    const [request] = create.mock.calls[0] as unknown as [
      Anthropic.MessageCreateParams,
    ]
    expect(request.model).toBe(ASK_MODEL)
    expect(request.output_config).toEqual({ effort: 'low' })
    const [system] = request.system as Anthropic.TextBlockParam[]
    expect(system.cache_control).toEqual({ type: 'ephemeral' })
    expect(system.text).toContain(ASK_RULES)
    expect(system.text).toContain(TRACK_GUIDE)
    expect(system.text).toContain(BMX_GUIDE)
    expect(system.text).toContain(QUESTION.rulebook)
    const [message] = request.messages
    expect(message.role).toBe('user')
    expect(message.content).toContain(QUESTION.facts)
    expect(message.content).toContain(QUESTION.question)
  })

  it('sends the conversation so far as earlier turns, before the facts', async () => {
    const { create, asker } = fakeClaude({ content: [text('July 10.')] })
    await asker({
      ...QUESTION,
      question: 'What about July?',
      history: [{ question: "When's the next race?", answer: 'June 5.' }],
    })
    const [request] = create.mock.calls[0] as unknown as [
      Anthropic.MessageCreateParams,
    ]
    expect(request.messages.map((m) => m.role)).toEqual([
      'user',
      'assistant',
      'user',
    ])
    expect(request.messages[0].content).toContain("When's the next race?")
    expect(request.messages[1].content).toBe('June 5.')
    expect(request.messages[2].content).toContain(QUESTION.facts)
    expect(request.messages[2].content).toContain('What about July?')
  })

  it('says the rulebook is missing when it is', async () => {
    const { create, asker } = fakeClaude({ content: [text('Not sure.')] })
    await asker({ ...QUESTION, rulebook: null })
    const [request] = create.mock.calls[0] as unknown as [
      Anthropic.MessageCreateParams,
    ]
    const [system] = request.system as Anthropic.TextBlockParam[]
    expect(system.text).toContain("The rulebook isn't loaded")
  })

  it('gives back the answer, without the thinking', async () => {
    const { asker } = fakeClaude({
      content: [
        { type: 'thinking', thinking: '', signature: 'x' },
        text('The next race is '),
        text('Saturday, December 19.'),
      ] as Anthropic.ContentBlock[],
    })
    expect(await asker(QUESTION)).toBe(
      'The next race is Saturday, December 19.',
    )
  })

  it('says it can only help with BMX when Claude declines', async () => {
    const { asker } = fakeClaude({ stop_reason: 'refusal', content: [] })
    expect(await asker(QUESTION)).toBe(DECLINED)
  })

  it('fails rather than give an answer cut off part way', async () => {
    const { asker } = fakeClaude({
      stop_reason: 'max_tokens',
      content: [text('The next race is on')],
    })
    await expect(asker(QUESTION)).rejects.toThrow()
  })

  it('gives up on Claude after a short wait, and tries once', () => {
    const client = claudeClient('test-key') as Anthropic
    expect(ASK_TIMEOUT_MS).toBeLessThanOrEqual(30_000)
    expect(client.timeout).toBe(ASK_TIMEOUT_MS)
    expect(client.maxRetries).toBe(0)
  })

  it('fails when there is no answer', async () => {
    const { asker } = fakeClaude({ content: [] })
    await expect(asker(QUESTION)).rejects.toThrow()
  })
})

describe("Moto looking up riders' points (D44)", () => {
  const lookUp = (id: string, input: unknown) =>
    ({
      type: 'tool_use',
      id,
      name: POINTS_TOOL.name,
      input,
    }) as unknown as Anthropic.ToolUseBlock

  /** Claude's replies in turn: a lookup each, then an answer. */
  function claudeLooking(...replies: Partial<Anthropic.Message>[]) {
    const create = vi.fn()
    for (const reply of replies)
      create.mockResolvedValueOnce({
        stop_reason: 'end_turn',
        content: [],
        ...reply,
      })
    return { create, asker: claudeAsker({ messages: { create } } as never) }
  }

  const requests = (create: ReturnType<typeof vi.fn>) =>
    create.mock.calls.map(
      ([request]) => request as Anthropic.MessageCreateParams,
    )

  it('looks points up when Claude asks, and answers from what it found', async () => {
    const { create, asker } = claudeLooking(
      {
        stop_reason: 'tool_use',
        content: [
          lookUp('t1', { kind: 'nag', list: '10 Boys', season: '2025' }),
        ],
      },
      { content: [text('Bo Two was second.')] },
    )
    const lookUpPoints = vi.fn(async () => '2nd Bo Two: 1,900 points')
    expect(
      await asker({
        ...QUESTION,
        question: 'Who was second in 10x NAG last year?',
        lookUpPoints,
      }),
    ).toBe('Bo Two was second.')
    expect(lookUpPoints).toHaveBeenCalledWith({
      kind: 'nag',
      list: '10 Boys',
      season: '2025',
    })
    const [first, second] = requests(create)
    expect(first.tools).toEqual([POINTS_TOOL])
    expect(second.messages.slice(-2)).toEqual([
      {
        role: 'assistant',
        content: [
          lookUp('t1', { kind: 'nag', list: '10 Boys', season: '2025' }),
        ],
      },
      {
        role: 'user',
        content: [
          {
            type: 'tool_result',
            tool_use_id: 't1',
            content: '<standings>\n2nd Bo Two: 1,900 points\n</standings>',
          },
        ],
      },
    ])
  })

  it("offers no lookup when points can't be looked up", async () => {
    const { create, asker } = claudeLooking({ content: [text('Saturday.')] })
    await asker(QUESTION)
    expect(requests(create)[0].tools).toBeUndefined()
  })

  it('says a lookup failed, so Claude can say so too', async () => {
    const { create, asker } = claudeLooking(
      { stop_reason: 'tool_use', content: [lookUp('t1', { rider: 'beebe' })] },
      { content: [text("I couldn't read the standings.")] },
    )
    await asker({
      ...QUESTION,
      lookUpPoints: async () => {
        throw new Error('D1 down')
      },
    })
    expect(requests(create)[1].messages.at(-1)).toEqual({
      role: 'user',
      content: [
        {
          type: 'tool_result',
          tool_use_id: 't1',
          content:
            "<standings>\nThe standings couldn't be read just now.\n</standings>",
          is_error: true,
        },
      ],
    })
  })

  it('looks one thing up a turn, and turns away lookups past the few allowed', async () => {
    const { create, asker } = claudeLooking(
      {
        stop_reason: 'tool_use',
        content: Array.from({ length: MOST_LOOKUPS + 1 }, (_, n) =>
          lookUp(`t${n}`, {}),
        ),
      },
      { content: [text('Here is what I found.')] },
    )
    const lookUpPoints = vi.fn(async () => 'Nothing.')
    await asker({ ...QUESTION, lookUpPoints })
    expect(lookUpPoints).toHaveBeenCalledTimes(MOST_LOOKUPS)
    const [first, second] = requests(create)
    expect(first.tool_choice).toEqual({
      type: 'auto',
      disable_parallel_tool_use: true,
    })
    const results = (
      second.messages.at(-1)!.content as Anthropic.ContentBlockParam[]
    ).filter((block) => block.type === 'tool_result')
    expect(results).toHaveLength(MOST_LOOKUPS + 1)
    expect(results.at(-1)).toMatchObject({
      tool_use_id: `t${MOST_LOOKUPS}`,
      is_error: true,
    })
    expect(second.tool_choice).toEqual({ type: 'none' })
  })

  it('gives each request only the time left of the wait for the whole question', async () => {
    vi.useFakeTimers({ now: new Date('2026-12-16T12:00:00Z') })
    try {
      const { create, asker } = claudeLooking(
        { stop_reason: 'tool_use', content: [lookUp('t1', {})] },
        { content: [text('Done.')] },
      )
      await asker({
        ...QUESTION,
        lookUpPoints: async () => {
          vi.setSystemTime(Date.now() + ASK_WAIT_MS - 3000)
          return 'Slow.'
        },
      })
      const [, [, firstOptions], [, secondOptions]] = [
        null,
        ...create.mock.calls,
      ] as unknown as [
        null,
        [unknown, { timeout: number }],
        [unknown, { timeout: number }],
      ]
      expect(firstOptions.timeout).toBe(ASK_TIMEOUT_MS)
      expect(secondOptions.timeout).toBe(3000)
    } finally {
      vi.useRealTimers()
    }
  })

  it('stops looking after a few lookups and has Claude answer', async () => {
    const looking = {
      stop_reason: 'tool_use' as const,
      content: [lookUp('t', {})],
    }
    const { create, asker } = claudeLooking(
      ...Array<Partial<Anthropic.Message>>(MOST_LOOKUPS).fill(looking),
      { content: [text('Here is what I found.')] },
    )
    const lookUpPoints = vi.fn(async () => 'Nothing.')
    expect(await asker({ ...QUESTION, lookUpPoints })).toBe(
      'Here is what I found.',
    )
    expect(lookUpPoints).toHaveBeenCalledTimes(MOST_LOOKUPS)
    const last = requests(create).at(-1)!
    expect(last.tool_choice).toEqual({ type: 'none' })
  })

  // Told only that it can't look anything more up, Claude sometimes said
  // nothing at all, and the rider got an error.
  it('tells Claude to answer now once the lookups are used up', async () => {
    const looking = {
      stop_reason: 'tool_use' as const,
      content: [lookUp('t', {})],
    }
    const { create, asker } = claudeLooking(
      ...Array<Partial<Anthropic.Message>>(MOST_LOOKUPS).fill(looking),
      { content: [text('Here is what I found.')] },
    )
    await asker({ ...QUESTION, lookUpPoints: async () => 'Nothing.' })
    // The last request holds the whole conversation: said once, at the end.
    const said = requests(create)
      .at(-1)!
      .messages.flatMap((message) =>
        typeof message.content === 'string' ? [] : message.content,
      )
      .filter((block) => block.type === 'text' && /answer/i.test(block.text))
    expect(said).toHaveLength(1)
    // After the lookups' answers, as the API allows.
    expect(
      (requests(create).at(-1)!.messages.at(-1)!.content as unknown[]).at(-1),
    ).toEqual(said[0])
  })
})
