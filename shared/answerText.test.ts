import { describe, expect, it } from 'vitest'
import { answerParts, mentionsDriving, spokenText } from './answerText'

describe('answers about drive times and distances (user, 2026-12-13)', () => {
  it('are found, however Moto puts it', () => {
    for (const text of [
      "Dixieland Nationals, about 2.5 hours' drive",
      'Bradley BMX is about 185 mi away.',
      'Noonday is about 150 miles.',
      'Music City BMX, Nashville: about 2 hours away',
      'The drive from Huntsville takes about 3 hours.',
      'Driving time is about 6 hours.',
      'It is a 1 hour trip.',
    ])
      expect(mentionsDriving(text), text).toBe(true)
  })

  it("aren't, when nothing is about getting somewhere", () => {
    for (const text of [
      'Saturday, December 19, at 9:00 am.',
      'Practice is 5:00 pm to 7:00 pm, two hours.',
      'Race for Life costs $10; motos take about 2 hours.',
      'BMX bikes have 20 inch wheels.',
      'Park in the driveway by the gate.',
      'Smiles all round at the finish.',
    ])
      expect(mentionsDriving(text), text).toBe(false)
  })
})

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
