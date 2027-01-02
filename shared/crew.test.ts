import { describe, expect, it } from 'vitest'
import {
  CrewLevel,
  JOB_NAMES,
  Job,
  MAX_RACES,
  POSITIONS,
  SignUpProblem,
  crewLevel,
  fillPositions,
  readSignUp,
  staffName,
} from './crew'
import { CrewAnswer } from './crewReminders'
import { HomeTrack } from './homeTrack'

describe('a race\'s positions, to fill one by one (user, 2026-12-31: "Fill positions instead")', () => {
  const member = (
    id: number,
    job: Job | null,
    answer: CrewAnswer | null = null,
  ) => ({ id, job, answer })

  it('lists every position of a full crew, most needed first, the corners together', () => {
    expect(POSITIONS).toEqual([
      Job.REGISTRATION,
      Job.CONCESSIONS,
      Job.SETUP,
      Job.GREETER,
      Job.CORNER,
      Job.CORNER,
      Job.CORNER,
      Job.ANNOUNCER,
      Job.FINISH,
      Job.GATE,
      Job.STAGING,
      Job.GRILL,
    ])
  })

  it('puts each person given a job in its position, and leaves the rest open', () => {
    const kim = member(1, Job.ANNOUNCER)
    const jo = member(2, Job.CORNER)
    const lee = member(3, Job.CORNER)
    const { positions } = fillPositions([kim, jo, lee])
    expect(positions.map((p) => p.member)).toEqual([
      null,
      null,
      null,
      null,
      jo,
      lee,
      null,
      kim,
      null,
      null,
      null,
      null,
    ])
    expect(positions.map((p) => p.job)).toEqual(POSITIONS)
  })

  it('lists who is coming with no position, and who has one already filled', () => {
    const sam = member(1, null)
    const kim = member(2, Job.ANNOUNCER)
    const pat = member(3, Job.ANNOUNCER)
    const { positions, unplaced, extra } = fillPositions([sam, kim, pat])
    expect(positions.filter((p) => p.member !== null)).toEqual([
      { job: Job.ANNOUNCER, member: kim },
    ])
    expect(unplaced).toEqual([sam])
    expect(extra).toEqual([pat])
  })

  it("leaves the position of one who can't make it open, and lists them apart", () => {
    const pat = member(1, Job.ANNOUNCER, CrewAnswer.NO)
    const kim = member(2, Job.GRILL, CrewAnswer.YES)
    const sam = member(3, null, CrewAnswer.NO)
    const filled = fillPositions([pat, kim, sam])
    expect(filled.positions.filter((p) => p.member !== null)).toEqual([
      { job: Job.GRILL, member: kim },
    ])
    expect(filled.cant).toEqual([pat, sam])
    expect(filled.unplaced).toEqual([])
    expect(filled.extra).toEqual([])
  })
})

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

  it('runs well with seven, and has a full crew with twelve, a stager among them (user, 2026-12-31: "Staging is another volunteer role")', () => {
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
      open: [Job.GATE, Job.STAGING, Job.CORNER, Job.CORNER, Job.GRILL],
    })
    const eleven = [...seven, Job.GATE, Job.CORNER, Job.CORNER, Job.GRILL]
    expect(crewLevel(eleven)).toMatchObject({
      level: CrewLevel.RUNS_WELL,
      open: [Job.STAGING],
    })
    expect(crewLevel([...eleven, Job.STAGING])).toEqual({
      level: CrewLevel.FULL,
      short: 0,
      open: [],
    })
    expect(JOB_NAMES[Job.STAGING]).toBe('Staging')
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
      likes: [Job.FINISH, Job.CORNER],
      races: ['2027-03-06', '2027-03-13'],
      homeTrack: null,
      zip: null,
    })
    expect(read({ ...GOOD, phone: '+1 205.555.0142' })).toMatchObject({
      phone: '2055550142',
    })
  })

  // Asked of new sign-ups (user, 2027-01-02); a page that doesn't send
  // them, as when races are picked before they were asked, keeps what's
  // saved.
  it('takes a home track and zip, or neither', () => {
    expect(
      read({ ...GOOD, homeTrack: HomeTrack.OAK_MOUNTAIN, zip: ' 35124 ' }),
    ).toMatchObject({ homeTrack: HomeTrack.OAK_MOUNTAIN, zip: '35124' })
    for (const none of [undefined, null, '']) {
      expect(read({ ...GOOD, homeTrack: none, zip: none })).toMatchObject({
        homeTrack: null,
        zip: null,
      })
    }
    expect(read({ ...GOOD, homeTrack: 'the park' })).toBe(
      SignUpProblem.HOME_TRACK,
    )
    expect(read({ ...GOOD, zip: '3512' })).toBe(SignUpProblem.ZIP)
    // One without the other is neither: each is asked for.
    expect(read({ ...GOOD, homeTrack: HomeTrack.OTHER })).toBe(
      SignUpProblem.ZIP,
    )
    expect(read({ ...GOOD, zip: '35124' })).toBe(SignUpProblem.HOME_TRACK)
    expect(read({ ...GOOD, zip: 35124 })).toBe(SignUpProblem.ZIP)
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

  it('asks nothing about showing the name, and ignores an older page that does (user, 2026-12-31: "Drop the checkbox")', () => {
    expect(read({ ...GOOD, showName: false })).toEqual(read(GOOD))
    expect(read(GOOD)).not.toHaveProperty('showName')
  })
})
