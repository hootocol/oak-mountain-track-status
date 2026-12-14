import type Anthropic from '@anthropic-ai/sdk'
import { describe, expect, it, vi } from 'vitest'
import {
  CHANGES_HEADING,
  NO_CHANGES,
  ReviewRole,
} from '../shared/forecastReview'
import { ASK_MODEL } from './ask'
import { claudeReviewer, type Review } from './review'

const REVIEW: Review = {
  rules: 'Rain closes the track at 0.2 in on a hot day.',
  days: 'Sun, Dec 13: rain 0.42 in; what happened: open',
  turns: [],
}

function fakeClaude(reply: Partial<Anthropic.Message>) {
  const create = vi.fn(async () => ({
    stop_reason: 'end_turn',
    content: [],
    ...reply,
  }))
  return { create, reviewer: claudeReviewer({ messages: { create } } as never) }
}

const text = (t: string) =>
  ({ type: 'text', text: t, citations: null }) as const

const sent = (create: ReturnType<typeof fakeClaude>['create']) =>
  (create.mock.calls[0] as unknown as [Anthropic.MessageCreateParams])[0]

describe('asking Claude for suggestions (user, 2026-12-14)', () => {
  it('sends the rules and the days first, and gives back its suggestions', async () => {
    const { create, reviewer } = fakeClaude({
      content: [text(' Count sunshine. ')],
    })
    expect(await reviewer(REVIEW)).toBe('Count sunshine.')
    const request = sent(create)
    expect(request.model).toBe(ASK_MODEL)
    expect(request.system).toMatch(/suggest specific changes/i)
    // The running list the page shows, and the operator deploys; theirs to
    // decide (user, 2026-12-14).
    expect(request.system).toContain(CHANGES_HEADING)
    expect(request.system).toContain(NO_CHANGES)
    expect(request.system).toMatch(/even against your advice/i)
    expect(request.system).not.toMatch(/can't change anything yourself/i)
    expect(request.messages).toHaveLength(1)
    const [first] = request.messages
    expect(first.role).toBe('user')
    const [opening] = first.content as Anthropic.TextBlockParam[]
    expect(opening.text).toContain(`<rules>\n${REVIEW.rules}\n</rules>`)
    expect(opening.text).toContain(`<days>\n${REVIEW.days}\n</days>`)
    expect(opening.cache_control).toEqual({ type: 'ephemeral' })
  })

  it('carries the conversation: its own turns as its, the operator as the user', async () => {
    const { create, reviewer } = fakeClaude({ content: [text('Yes.')] })
    await reviewer({
      ...REVIEW,
      turns: [
        { role: ReviewRole.REVIEWER, text: 'Count sunshine.' },
        { role: ReviewRole.OPERATOR, text: 'And wind?' },
      ],
    })
    expect(sent(create).messages.slice(1)).toEqual([
      { role: 'assistant', content: 'Count sunshine.' },
      { role: 'user', content: 'And wind?' },
    ])
  })

  it('fails rather than give half an answer, or none', async () => {
    await expect(
      fakeClaude({
        stop_reason: 'max_tokens',
        content: [text('Count')],
      }).reviewer(REVIEW),
    ).rejects.toThrow()
    await expect(fakeClaude({ content: [] }).reviewer(REVIEW)).rejects.toThrow()
  })
})
