import { describe, expect, it } from 'vitest'
import {
  FEEDBACK_KINDS,
  FeedbackKind,
  FeedbackProblem,
  MAX_FEEDBACK,
  feedbackProblem,
} from './feedback'

describe('feedback about the site (user, 2026-12-13)', () => {
  it('has to say something, briefly', () => {
    expect(feedbackProblem('', null)).toBe(FeedbackProblem.EMPTY)
    expect(feedbackProblem('   ', null)).toBe(FeedbackProblem.EMPTY)
    expect(feedbackProblem(42, null)).toBe(FeedbackProblem.EMPTY)
    expect(feedbackProblem('a'.repeat(MAX_FEEDBACK), null)).toBeNull()
    expect(feedbackProblem('a'.repeat(MAX_FEEDBACK + 1), null)).toBe(
      FeedbackProblem.LONG,
    )
  })

  it('may say what kind it is, or not', () => {
    for (const kind of Object.values(FeedbackKind))
      expect(feedbackProblem('More races, please', kind)).toBeNull()
    expect(feedbackProblem('More races, please', undefined)).toBeNull()
    expect(feedbackProblem('More races, please', 'rant')).toBe(
      FeedbackProblem.KIND,
    )
  })

  it("gives each kind words a rider understands: what they'd add, what's wrong, what they like", () => {
    expect(FEEDBACK_KINDS.map(({ kind }) => kind)).toEqual([
      FeedbackKind.IDEA,
      FeedbackKind.PROBLEM,
      FeedbackKind.LIKE,
    ])
    expect(FEEDBACK_KINDS.map(({ words }) => words)).toEqual([
      'Something to add',
      "Something's not right",
      'Something I like',
    ])
  })
})
