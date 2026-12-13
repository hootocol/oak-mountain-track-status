import type Anthropic from '@anthropic-ai/sdk'
import { describe, expect, it, vi } from 'vitest'
import { ASK_RULES, DECLINED, TRACK_GUIDE } from '../shared/ask'
import { BMX_GUIDE } from '../shared/bmxTracks'
import {
  ASK_MODEL,
  ASK_TIMEOUT_MS,
  claudeAsker,
  claudeClient,
  type Question,
} from './ask'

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
