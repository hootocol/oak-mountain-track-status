import { describe, expect, it } from 'vitest'
import { MotoSign, busiest, signsOf, type MotoPerson } from './motoUse'

const at = (clock: string) => `2026-12-15T${clock}Z`

const person = (over: Partial<MotoPerson> = {}): MotoPerson => ({
  label: 'Person 1',
  asks: 6,
  questions: [at('14:00'), at('15:30'), at('19:05')].map((askedAt) => ({
    askedAt,
    question: 'When is the next race?',
    answer: 'Saturday.',
  })),
  visits: 3,
  notFromSite: 0,
  ...over,
})

describe('telling misuse of Moto from heavy real use (user, 2026-12-15)', () => {
  it('finds the most questions asked in any 10 minutes', () => {
    expect(busiest([])).toBe(0)
    expect(busiest([at('14:00')])).toBe(1)
    expect(
      busiest([
        at('14:00'),
        at('14:05'),
        at('14:09'),
        // Ten minutes after the first: a window of its own.
        at('14:10'),
        at('14:30'),
      ]),
    ).toBe(3)
    // Out of order is fine.
    expect(busiest([at('14:21'), at('14:00'), at('14:20')])).toBe(2)
  })

  it('sees nothing odd in someone asking through the day from the site', () => {
    expect(signsOf(person())).toEqual([])
  })

  it('flags 8 or more questions in 10 minutes', () => {
    const quick = Array.from({ length: 8 }, (_, i) => ({
      askedAt: at(`14:0${i}`),
      question: 'Hi',
      answer: null,
    }))
    expect(signsOf(person({ questions: quick }))).toEqual([MotoSign.FAST])
    expect(signsOf(person({ questions: quick.slice(1) }))).toEqual([])
  })

  it('flags someone who never opened the site, only asked Moto', () => {
    expect(signsOf(person({ visits: 0 }))).toEqual([MotoSign.NO_VISITS])
  })

  it('flags questions sent without the header a browser on the site adds', () => {
    expect(signsOf(person({ notFromSite: 1 }))).toEqual([
      MotoSign.NOT_FROM_SITE,
    ])
  })
})
