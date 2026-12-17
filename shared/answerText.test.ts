import { describe, expect, it } from 'vitest'
import {
  DRIVING_REMINDER,
  answerParts,
  mentionsDriving,
  spokenText,
  withoutDrivingReminder,
} from './answerText'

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

// Where drive times are from, said every time (user, 2026-12-17).
describe('where drive times and distances are from', () => {
  it('says under the answer they are from Oak Mountain BMX, unless a start was named, and how to name one', () => {
    expect(DRIVING_REMINDER).toMatch(
      /^Drive times and distances are from Oak Mountain BMX, unless you told Moto where you're starting\./,
    )
    expect(DRIVING_REMINDER).toContain(
      'Leaving from somewhere else? Add your town to your question.',
    )
    // Still says they're rough.
    expect(DRIVING_REMINDER).toMatch(/rough estimates/)
    expect(DRIVING_REMINDER).toMatch(/map app/)
  })

  it('shows for a drive time given as hours from a place', () => {
    for (const text of [
      "It's about 4 hours from Oak Mountain BMX.",
      'Bradley BMX is 3 hours from Birmingham.',
      'About 45 minutes from Pelham.',
    ])
      expect(mentionsDriving(text), text).toBe(true)
    expect(mentionsDriving('Gates open 2 hours from now.')).toBe(false)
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

describe("Moto's own reminder that drive times are rough (user, 2026-12-13)", () => {
  it('comes out of the answer: the page says it once, in its box', () => {
    expect(
      withoutDrivingReminder(
        'Fountain City is about 70 miles.\nDrive times and distances are rough estimates; double-check them with a map app before you go.',
      ),
    ).toBe('Fountain City is about 70 miles.')
    expect(
      withoutDrivingReminder(
        'Fountain City is about 70 miles. These drive times are rough estimates, so check a map app first. Races are on Sundays.',
      ),
    ).toBe('Fountain City is about 70 miles. Races are on Sundays.')
    expect(
      withoutDrivingReminder(
        'Two:\n- Cajun, 5 hours\n- Carolina, 7 hours\nDistances are rough estimates: double-check them before you go.',
      ),
    ).toBe('Two:\n- Cajun, 5 hours\n- Carolina, 7 hours')
  })

  it('leaves everything else as it is', () => {
    for (const text of [
      'Saturday, December 19, at 9:00 am.',
      "It's a rough track after rain, about an hour's drive.",
      'Check the drive with a map app.',
      'Two:\n- Cajun\n- Carolina',
    ])
      expect(withoutDrivingReminder(text), text).toBe(text)
  })

  it('is said once, at the end, when an answer is read aloud', () => {
    expect(
      spokenText(
        'Fountain City is about 70 miles.\nDrive times and distances are rough estimates; double-check them with a map app before you go.',
      ),
    ).toBe(`Fountain City is about 70 miles. ${DRIVING_REMINDER}`)
    expect(spokenText('Fountain City is about 70 miles.')).toBe(
      `Fountain City is about 70 miles. ${DRIVING_REMINDER}`,
    )
    expect(spokenText('Saturday.')).toBe('Saturday.')
  })
})
