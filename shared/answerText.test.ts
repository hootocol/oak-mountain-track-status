import { describe, expect, it } from 'vitest'
import { answerParts, spokenText } from './answerText'

describe("an answer's lists (user, 2026-12-13)", () => {
  it('groups dash or star items into lists, between sentences', () => {
    expect(answerParts('Two:\n- Cajun\n* Carolina\n\nWatch.')).toEqual([
      'Two:',
      ['Cajun', 'Carolina'],
      'Watch.',
    ])
  })

  it('leaves a sentence starting with a minus number alone', () => {
    expect(answerParts('-5°F tonight.')).toEqual(['-5°F tonight.'])
  })

  it('has nothing to show for nothing', () => {
    expect(answerParts('')).toEqual([])
    expect(spokenText('')).toBe('')
  })

  it('says items as sentences, without trailing commas', () => {
    expect(spokenText('Two:\n- Cajun,\n- Carolina')).toBe(
      'Two: Cajun. Carolina.',
    )
  })
})
