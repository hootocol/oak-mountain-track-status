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
  instructionIn,
  CHANGES_HEADING,
  NO_CHANGES,
  changesIn,
  splitAnswer,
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
    sunHours: null,
    windMph: null,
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
          sunHours: 7.2,
          windMph: 14,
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
      'Sun, Dec 13: rain 0.42 in (0.3 in overnight), high 61°F, 7.2 hours of sun, wind up to 14 mph; 6 AM estimate: likely closed (Rain overnight.); the day before: likely closed: wet track; what happened: open; operator\'s note: "Sun is out, it dried fast."',
    )
  })

  it("says what isn't known, and that today isn't over", () => {
    expect(reviewDaysText([day({ date: '2026-12-14' })], '2026-12-14')).toBe(
      'Mon, Dec 14 (today, so far): rain not known, high not known, sun not known, wind not known; 6 AM estimate: none; the day before: none; what happened: not known',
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
    const kept = reviewerText(text) ?? ''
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

// A change is made by Claude Code on GitHub (user, 2026-12-14): the running
// list of changes under the conversation, which each answer updates, and the
// operator deploys when it looks right to them.
describe('the changes to make', () => {
  const answer = (text: string, changes: string) =>
    `${text}\n\n${CHANGES_HEADING}\n\n${changes}`
  const sunny = '- Close the track at 0.25 in on sunny days (was 0.15 in).'
  const none = `- ${NO_CHANGES}`

  it("splits Claude's answer from its running list of changes", () => {
    expect(splitAnswer(answer('Sun dries it.', sunny))).toEqual({
      answer: 'Sun dries it.',
      changes: sunny,
      listed: true,
    })
    expect(splitAnswer('Just talk.')).toEqual({
      answer: 'Just talk.',
      changes: null,
      listed: false,
    })
    expect(splitAnswer(answer('Nothing yet.', none))).toEqual({
      answer: 'Nothing yet.',
      changes: null,
      listed: true,
    })
  })

  it('is the latest list Claude gave: a later one replaces it, an answer without one keeps it', () => {
    const windy = `${sunny}\n- Close at 0.25 in on windy days too.`
    expect(
      changesIn([
        reviewer(answer('A', sunny)),
        operator('And wind'),
        reviewer(answer('B', windy)),
      ]),
    ).toBe(windy)
    expect(
      changesIn([
        reviewer(answer('A', sunny)),
        operator('Why?'),
        reviewer('Because.'),
      ]),
    ).toBe(sunny)
    expect(
      changesIn([
        reviewer(answer('A', sunny)),
        operator('Drop it'),
        reviewer(answer('OK', none)),
      ]),
    ).toBeNull()
    expect(changesIn([reviewer('Hello')])).toBeNull()
  })

  it('keeps the list whole when a long answer is cut', () => {
    const kept = reviewerText(answer('a'.repeat(REVIEWER_MAX), sunny))
    expect(kept?.length).toBeLessThanOrEqual(REVIEWER_MAX)
    expect(splitAnswer(kept ?? '').changes).toBe(sunny)
    expect(splitAnswer(kept ?? '').answer).toContain('(Cut short')
  })

  // Review, 2026-12-14: a cut must never make up a change or bring back one
  // the operator dropped.
  it('keeps a long list whole too, and an emptied list empty', () => {
    const long = Array.from(
      { length: 45 },
      (_, i) => `- Change ${i}: close at 0.${i} in.`,
    ).join('\n')
    const kept = reviewerText(answer('b'.repeat(1800), long))
    expect(splitAnswer(kept ?? '').changes).toBe(long)
    const emptied = reviewerText(answer('c'.repeat(REVIEWER_MAX), none))
    expect(
      changesIn([
        reviewer(answer('A', sunny)),
        operator('Drop it all'),
        reviewer(emptied ?? ''),
      ]),
    ).toBeNull()
  })

  it("won't keep a list too long to fit, rather than cut it", () => {
    const huge = `- ${'d'.repeat(REVIEWER_MAX)}`
    expect(reviewerText(answer('Here.', huge))).toBeNull()
  })

  it('reads only the list, whatever its bullets, and leaves what follows it in the answer', () => {
    expect(
      splitAnswer(
        `Sun.\n\n## Changes to make:\n\n* One.\n1. Two.\n\nWant me to look at wind next?`,
      ),
    ).toEqual({
      answer: 'Sun.\n\nWant me to look at wind next?',
      changes: '- One.\n- Two.',
      listed: true,
    })
  })

  it('takes any way of saying the list is empty as empty', () => {
    for (const empty of [
      '- None yet',
      '* None yet.',
      '- *None yet.*',
      '- Nothing yet.',
      '- none',
      '',
    ])
      expect(splitAnswer(answer('A', empty)).changes).toBeNull()
  })

  it('reads the last list, and not the heading mentioned in a sentence', () => {
    const quoted = `I'll keep the ${CHANGES_HEADING} list as it is.`
    expect(
      changesIn([
        reviewer(answer('A', sunny)),
        operator('Ok'),
        reviewer(quoted),
      ]),
    ).toBe(sunny)
    expect(
      splitAnswer(
        `${CHANGES_HEADING}\n\n- Old.\n\n${CHANGES_HEADING}\n\n${sunny}`,
      ).changes,
    ).toBe(sunny)
  })

  it('reads the changes back from an issue edited on GitHub, with Windows line ends', () => {
    const { body } = changeIssue([reviewer(answer('A', sunny))], '2026-12-14')
    expect(instructionIn(body.replace(/\n/g, '\r\n'))).toBe(sunny)
  })

  it('can be sent once the conversation ends on Claude, with a list', () => {
    expect(changeProblem([reviewer(answer('A', sunny))])).toBeNull()
    expect(
      changeProblem([
        reviewer('A'),
        operator('Yes, but less'),
        reviewer(answer('B', sunny)),
      ]),
    ).toBeNull()
  })

  it('needs a list of changes to send', () => {
    expect(changeProblem([reviewer('Count sunshine?')])).toBe(
      ReviewProblem.NO_CHANGES,
    )
    expect(changeProblem([reviewer(answer('Not yet.', none))])).toBe(
      ReviewProblem.NO_CHANGES,
    )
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
      i % 2 ? operator('More') : reviewer(answer('Try this', sunny)),
    )
    expect(changeProblem(longest)).toBeNull()
    expect(
      changeProblem([...longest, operator('A'), reviewer(answer('B', sunny))]),
    ).toBe(ReviewProblem.TOO_LONG)
  })

  it("writes it up for GitHub: the changes first, as the operator's, then the conversation in order", () => {
    const issue = changeIssue(
      [
        reviewer(answer('Count sunshine.', sunny)),
        operator('Only in summer?'),
        reviewer('Yes.'),
      ],
      '2026-12-14',
    )
    expect(issue.title).toBe('Forecast change agreed Mon, Dec 14')
    expect(issue.labels).toEqual([CHANGE_LABEL])
    expect(issue.body.indexOf(sunny)).toBeLessThan(
      issue.body.indexOf('Count sunshine.'),
    )
    const said = ['Count sunshine.', 'Only in summer?', 'Yes.'].map((text) =>
      issue.body.indexOf(text),
    )
    expect(said.every((at, i) => at > (said[i - 1] ?? 0))).toBe(true)
    expect(issue.body).toContain('### Operator')
    // Read back as written, for the page to show what was asked.
    expect(instructionIn(issue.body)).toBe(sunny)
  })

  it('reads no changes from an issue written before there was a list', () => {
    expect(instructionIn('The conversation\n\n### Claude\n\nYes.')).toBeNull()
    expect(instructionIn(null)).toBeNull()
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
