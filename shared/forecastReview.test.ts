import { describe, expect, it } from 'vitest'
import {
  NOTE_MAX,
  REPLY_MAX,
  REVIEWER_MAX,
  REVIEW_TURNS,
  ReviewProblem,
  ReviewRole,
  noteProblem,
  reviewDaysText,
  reviewerText,
  turnsProblem,
  changeIssue,
  changeProblem,
  CHANGE_LABEL,
  ChangeStage,
  STAGE_LABEL,
  STAGES_IN_ORDER,
  isFinished,
  isMoving,
  stageOf,
  type ReviewDay,
  type ReviewTurn,
} from './forecastReview'
import { Happened } from './forecastAccuracy'
import { OutlookKind } from './outlook'
import { OpenChance } from './trackDrying'

const reviewer = (text: string): ReviewTurn => ({
  role: ReviewRole.REVIEWER,
  text,
})
const operator = (text: string): ReviewTurn => ({
  role: ReviewRole.OPERATOR,
  text,
})

describe("the operator's note on a day (user, 2026-12-14)", () => {
  it('takes text up to the limit', () => {
    expect(noteProblem('Sun is out, the track is fine.')).toBeNull()
    expect(noteProblem('x'.repeat(NOTE_MAX))).toBeNull()
    expect(noteProblem('')).toBeNull()
  })

  it('turns away a note too long, or not text', () => {
    expect(noteProblem('x'.repeat(NOTE_MAX + 1))).toBe(
      ReviewProblem.NOTE_TOO_LONG,
    )
    expect(noteProblem(42)).toBe(ReviewProblem.NOT_A_NOTE)
    expect(noteProblem(undefined)).toBe(ReviewProblem.NOT_A_NOTE)
  })
})

describe('a review conversation', () => {
  it('starts empty, with the reviewer speaking first', () => {
    expect(turnsProblem([])).toBeNull()
    expect(
      turnsProblem([reviewer('Try 0.25 in.'), operator('Why?')]),
    ).toBeNull()
  })

  it('takes turns, and ends on the operator', () => {
    expect(turnsProblem([operator('Hi')])).toBe(ReviewProblem.BAD_TURNS)
    expect(turnsProblem([reviewer('Try 0.25 in.')])).toBe(
      ReviewProblem.BAD_TURNS,
    )
    expect(turnsProblem([reviewer('A'), reviewer('B')])).toBe(
      ReviewProblem.BAD_TURNS,
    )
  })

  it('turns away what is not a conversation', () => {
    expect(turnsProblem(undefined)).toBe(ReviewProblem.BAD_TURNS)
    expect(turnsProblem([reviewer('A'), { role: 'operator' }])).toBe(
      ReviewProblem.BAD_TURNS,
    )
    expect(turnsProblem([reviewer('A'), operator('  ')])).toBe(
      ReviewProblem.BAD_TURNS,
    )
    expect(turnsProblem([reviewer('A'), { role: 'admin', text: 'B' }])).toBe(
      ReviewProblem.BAD_TURNS,
    )
  })

  it('is kept to a length', () => {
    const turns = Array.from({ length: REVIEW_TURNS + 2 }, (_, i) =>
      i % 2 ? operator('More?') : reviewer('Yes.'),
    )
    expect(turnsProblem(turns.slice(0, REVIEW_TURNS))).toBeNull()
    expect(turnsProblem(turns)).toBe(ReviewProblem.TOO_LONG)
  })
})

describe('the days the review reads', () => {
  const day = (over: Partial<ReviewDay>): ReviewDay => ({
    date: '2026-12-13',
    rainIn: null,
    nightRainIn: null,
    highF: null,
    morning: null,
    why: null,
    dayBefore: null,
    happened: null,
    note: null,
    ...over,
  })

  it("puts a day's weather, forecasts, what happened and the note on one line", () => {
    const text = reviewDaysText(
      [
        day({
          rainIn: 0.42,
          nightRainIn: 0.3,
          highF: 61.4,
          morning: OpenChance.LIKELY_CLOSED,
          why: 'Rain overnight.',
          dayBefore: OutlookKind.WET,
          happened: Happened.OPEN,
          note: 'Sun is out, it dried fast.',
        }),
      ],
      '2026-12-20',
    )
    expect(text).toBe(
      'Sun, Dec 13: rain 0.42 in (0.3 in overnight), high 61°F; 6 AM estimate: likely closed (Rain overnight.); the day before: likely closed: wet track; what happened: open; operator\'s note: "Sun is out, it dried fast."',
    )
  })

  it("says what isn't known, and that today isn't over", () => {
    expect(reviewDaysText([day({ date: '2026-12-14' })], '2026-12-14')).toBe(
      'Mon, Dec 14 (today, so far): rain not known, high not known; 6 AM estimate: none; the day before: none; what happened: not known',
    )
  })

  it('lists days oldest first, a line each', () => {
    const text = reviewDaysText(
      [day({ date: '2026-12-12' }), day({ date: '2026-12-13' })],
      '2026-12-20',
    )
    expect(text.split('\n').map((l) => l.slice(0, 11))).toEqual([
      'Sat, Dec 12',
      'Sun, Dec 13',
    ])
  })
})

describe("Claude's turns, kept to a length (user, 2026-12-14)", () => {
  it('keeps a turn that fits as it is', () => {
    expect(reviewerText('Count sunshine.')).toBe('Count sunshine.')
    expect(reviewerText('x'.repeat(REVIEWER_MAX))).toHaveLength(REVIEWER_MAX)
  })

  it('cuts a long one at its last paragraph that fits, and says so', () => {
    const first = 'a'.repeat(REVIEWER_MAX / 2)
    const text = `${first}\n\n${'b'.repeat(REVIEWER_MAX)}`
    const kept = reviewerText(text)
    expect(kept.startsWith(`${first}\n\n(Cut short`)).toBe(true)
    expect(kept.length).toBeLessThanOrEqual(REVIEWER_MAX)
    expect(turnsProblem([reviewer(kept), operator('Go on')])).toBeNull()
  })

  it('cuts one with no paragraphs to the limit', () => {
    const kept = reviewerText('c'.repeat(REVIEWER_MAX + 50))
    expect(kept).toHaveLength(REVIEWER_MAX)
  })

  it("takes Claude's turns longer than a reply, but not past their limits", () => {
    expect(
      turnsProblem([reviewer('x'.repeat(REVIEWER_MAX)), operator('Go on')]),
    ).toBeNull()
    expect(
      turnsProblem([reviewer('x'.repeat(REVIEWER_MAX + 1)), operator('Go')]),
    ).toBe(ReviewProblem.BAD_TURNS)
    expect(
      turnsProblem([reviewer('Yes'), operator('x'.repeat(REPLY_MAX + 1))]),
    ).toBe(ReviewProblem.BAD_TURNS)
  })
})

// A change agreed is made by Claude Code on GitHub (user, 2026-12-14).
describe('a change agreed in the conversation', () => {
  it('takes a conversation that ends on Claude', () => {
    expect(changeProblem([reviewer('Count sunshine.')])).toBeNull()
    expect(
      changeProblem([reviewer('A'), operator('Yes, but less'), reviewer('B')]),
    ).toBeNull()
  })

  it("turns away one that doesn't end on Claude, is out of order, or too long", () => {
    expect(changeProblem([])).toBe(ReviewProblem.BAD_TURNS)
    expect(changeProblem([reviewer('A'), operator('B')])).toBe(
      ReviewProblem.BAD_TURNS,
    )
    expect(changeProblem([operator('A'), reviewer('B'), operator('C')])).toBe(
      ReviewProblem.BAD_TURNS,
    )
    expect(changeProblem('turns')).toBe(ReviewProblem.BAD_TURNS)
    const longest = Array.from({ length: REVIEW_TURNS + 1 }, (_, i) =>
      i % 2 ? operator('More') : reviewer('Try this'),
    )
    expect(changeProblem(longest)).toBeNull()
    expect(changeProblem([...longest, operator('A'), reviewer('B')])).toBe(
      ReviewProblem.TOO_LONG,
    )
  })

  it('writes it up for GitHub: who said what, in order, and what to do', () => {
    const issue = changeIssue(
      [
        reviewer('Count sunshine.'),
        operator('Only in summer?'),
        reviewer('Yes.'),
      ],
      '2026-12-14',
    )
    expect(issue.title).toBe('Forecast change agreed Mon, Dec 14')
    expect(issue.labels).toEqual([CHANGE_LABEL])
    expect(issue.body).toContain('the last of Claude')
    const said = ['Count sunshine.', 'Only in summer?', 'Yes.'].map((text) =>
      issue.body.indexOf(text),
    )
    expect(said.every((at, i) => at > (said[i - 1] ?? 0))).toBe(true)
    expect(issue.body).toContain('### Operator')
  })
})

// Each change's progress, shown as it goes (user, 2026-12-14).
describe("a change's stage", () => {
  it('is read from its stage label', () => {
    expect(stageOf([CHANGE_LABEL, `${STAGE_LABEL}testing`])).toBe(
      ChangeStage.TESTING,
    )
    expect(stageOf([`${STAGE_LABEL}done`, CHANGE_LABEL])).toBe(ChangeStage.DONE)
  })

  it('is planning before the workflow sets one, and ignores stages it knows nothing of', () => {
    expect(stageOf([CHANGE_LABEL])).toBe(ChangeStage.PLANNING)
    expect(stageOf([`${STAGE_LABEL}dancing`])).toBe(ChangeStage.PLANNING)
  })

  it('goes in order to done, and is finished when done or stopped', () => {
    expect(STAGES_IN_ORDER).toEqual([
      ChangeStage.PLANNING,
      ChangeStage.DEVELOPING,
      ChangeStage.TESTING,
      ChangeStage.APPROVING,
      ChangeStage.DEPLOYING,
      ChangeStage.DONE,
    ])
    expect(isFinished(ChangeStage.DONE)).toBe(true)
    expect(isFinished(ChangeStage.STOPPED)).toBe(true)
    expect(isFinished(ChangeStage.DEPLOYING)).toBe(false)
  })

  it('is moving only while GitHub is at work, not while it waits on the operator', () => {
    expect(isMoving(ChangeStage.PLANNING)).toBe(true)
    expect(isMoving(ChangeStage.TESTING)).toBe(true)
    expect(isMoving(ChangeStage.DEPLOYING)).toBe(true)
    expect(isMoving(ChangeStage.APPROVING)).toBe(false)
    expect(isMoving(ChangeStage.DONE)).toBe(false)
    expect(isMoving(ChangeStage.STOPPED)).toBe(false)
  })
})
