import { describe, expect, it } from 'vitest'
import {
  CrewLevel,
  Job,
  MAX_RACES,
  SignUpProblem,
  crewLevel,
  readSignUp,
  shownName,
  staffName,
} from './crew'

describe("a race's crew level, counted by job (PLAN item 19)", () => {
  it('needs three to run: registration, concessions and setup', () => {
    expect(crewLevel([])).toEqual({
      level: CrewLevel.SHORT,
      short: 3,
      open: [Job.REGISTRATION, Job.CONCESSIONS, Job.SETUP],
    })
    expect(crewLevel([Job.CONCESSIONS, null])).toEqual({
      level: CrewLevel.SHORT,
      short: 1,
      open: [Job.SETUP],
    })
  })

  it('lets anyone not given a job fill whatever is open, first things first', () => {
    expect(crewLevel([null, null, null])).toMatchObject({
      level: CrewLevel.CAN_RUN,
      open: [Job.GREETER, Job.CORNER, Job.ANNOUNCER, Job.FINISH],
    })
  })

  it('counts jobs, not heads: three announcers still need the rest', () => {
    expect(
      crewLevel([Job.ANNOUNCER, Job.ANNOUNCER, Job.ANNOUNCER]),
    ).toMatchObject({
      level: CrewLevel.SHORT,
      short: 3,
      open: [Job.REGISTRATION, Job.CONCESSIONS, Job.SETUP],
    })
  })

  it('runs well with seven, and has a full crew with eleven', () => {
    const seven = [
      Job.REGISTRATION,
      Job.CONCESSIONS,
      Job.SETUP,
      Job.GREETER,
      Job.CORNER,
      Job.ANNOUNCER,
      Job.FINISH,
    ]
    expect(crewLevel(seven)).toMatchObject({
      level: CrewLevel.RUNS_WELL,
      open: [Job.GATE, Job.CORNER, Job.CORNER, Job.GRILL],
    })
    expect(
      crewLevel([...seven, Job.GATE, Job.CORNER, Job.CORNER, Job.GRILL]),
    ).toEqual({ level: CrewLevel.FULL, short: 0, open: [] })
  })

  it('takes at most three corner workers: a fourth counts once given another job', () => {
    expect(
      crewLevel([
        Job.REGISTRATION,
        Job.CONCESSIONS,
        Job.SETUP,
        Job.CORNER,
        Job.CORNER,
        Job.CORNER,
        Job.CORNER,
      ]),
    ).toMatchObject({
      level: CrewLevel.CAN_RUN,
      open: [Job.GREETER, Job.ANNOUNCER, Job.FINISH],
    })
  })
})

describe('names', () => {
  it('shows families a first name and last initial, or nothing', () => {
    expect(shownName('Sarah', 'Mitchell', true)).toBe('Sarah M.')
    expect(shownName('Sarah', 'Mitchell', false)).toBeNull()
    expect(shownName('Ann', 'de la Cruz', true)).toBe('Ann D.')
    // The initial is the last name's first letter; with none, no initial.
    expect(shownName('Gerard', "'t Hooft", true)).toBe('Gerard T.')
    expect(shownName('Sarah', '', true)).toBe('Sarah')
  })

  it('shows staff the whole name', () => {
    expect(staffName('Sarah', 'Mitchell')).toBe('Sarah Mitchell')
  })
})

describe('a sign-up', () => {
  const GOOD = {
    firstName: ' Sarah ',
    lastName: 'Mitchell',
    phone: '(205) 555-0142',
    email: ' Sarah.Mitchell@Example.com ',
    showName: true,
    likes: [Job.FINISH, Job.CORNER],
    races: ['2027-03-06', '2027-03-13'],
  }
  const read = (input: Record<string, unknown>) => {
    const got = readSignUp(input)
    return 'problem' in got ? got.problem : got.signUp
  }

  it('is tidied, the phone to its ten digits', () => {
    expect(read(GOOD)).toEqual({
      firstName: 'Sarah',
      lastName: 'Mitchell',
      phone: '2055550142',
      email: 'sarah.mitchell@example.com',
      showName: true,
      likes: [Job.FINISH, Job.CORNER],
      races: ['2027-03-06', '2027-03-13'],
    })
    expect(read({ ...GOOD, phone: '+1 205.555.0142' })).toMatchObject({
      phone: '2055550142',
    })
  })

  it('needs a first and last name', () => {
    for (const firstName of ['', '  ', 'x'.repeat(31), 'Sa\nrah', 7]) {
      expect(read({ ...GOOD, firstName })).toBe(SignUpProblem.FIRST_NAME)
    }
    for (const lastName of ['', 'M\u200b', undefined]) {
      expect(read({ ...GOOD, lastName })).toBe(SignUpProblem.LAST_NAME)
    }
  })

  it('needs a US mobile number', () => {
    for (const phone of [
      '',
      '555-0142',
      '205555014',
      '20555501421',
      '1205555014x',
      2055550142,
    ]) {
      expect(read({ ...GOOD, phone })).toBe(SignUpProblem.PHONE)
    }
  })

  it('needs an email address (user, 2026-12-31: "they need to give us their email address")', () => {
    for (const email of [
      '',
      '   ',
      'sarah',
      'sarah@',
      '@example.com',
      'sarah@example',
      'sarah mitchell@example.com',
      'sarah@@example.com',
      'sarah@example.com, kim@example.com',
      '<sarah@example.com>',
      'sarah\u200b@example.com',
      // Half an emoji, which no mail link can carry.
      'sarah\ud83d@example.com',
      'sarah@example.com\nBcc: kim@example.com',
      `${'s'.repeat(250)}@example.com`,
      // Anything that could add a recipient or a header, each on its own.
      'a,b@x.com',
      'a;b@x.com',
      'a<b@x.com',
      'a>b@x.com',
      'a"b@x.com',
      'a(b@x.com',
      'a)b@x.com',
      'a\\b@x.com',
      'a@b@x.com',
      'a\rb@x.com',
      // Typos that would only bounce later.
      'sarah@example..com',
      'sarah@.example.com',
      '.sarah@example.com',
      'sarah.@example.com',
      'sa..rah@example.com',
      'sarah@example.com:25',
      'sarah@example.com/.x',
      'sarah@example.123',
      'sarah@exa_mple.com',
      'sarah@example.com\\',
      'sarah@-example.com',
      'sarah@example-.com',
      undefined,
      7,
    ]) {
      expect(read({ ...GOOD, email })).toBe(SignUpProblem.EMAIL)
    }
    for (const email of [
      'kim+bmx@mail.example.org',
      "o'brien@example.com",
      'josé@example.com',
      'sarah😀@example.com',
      'kim@my-track.example.co',
      'k@x.io',
    ]) {
      expect(read({ ...GOOD, email })).toMatchObject({ email })
    }
  })

  it('needs no races: joining the volunteer list is a sign-up too (user, 2026-12-31)', () => {
    expect(read({ ...GOOD, races: [] })).toMatchObject({ races: [] })
  })

  it('takes only jobs there are, once each', () => {
    expect(read({ ...GOOD, likes: ['juggling'] })).toBe(SignUpProblem.LIKES)
    expect(read({ ...GOOD, likes: 'finish' })).toBe(SignUpProblem.LIKES)
    expect(read({ ...GOOD, likes: [Job.FINISH, Job.FINISH] })).toMatchObject({
      likes: [Job.FINISH],
    })
  })

  it('takes race days, each once, and no more than a season has', () => {
    expect(read({ ...GOOD, races: ['2027-3-6'] })).toBe(SignUpProblem.RACES)
    expect(read({ ...GOOD, races: 'all' })).toBe(SignUpProblem.RACES)
    expect(
      read({
        ...GOOD,
        races: Array.from({ length: MAX_RACES + 1 }, () => '2027-03-06'),
      }),
    ).toMatchObject({ races: ['2027-03-06'] })
    const many = Array.from(
      { length: MAX_RACES + 1 },
      (_, i) =>
        `2027-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`,
    )
    expect(read({ ...GOOD, races: many })).toBe(SignUpProblem.RACES)
  })

  it('needs to know whether to show the name', () => {
    expect(read({ ...GOOD, showName: 'yes' })).toBe(SignUpProblem.SHOW_NAME)
  })
})
