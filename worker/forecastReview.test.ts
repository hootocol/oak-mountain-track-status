import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Happened } from '../shared/forecastAccuracy'
import {
  DAY_NOTE_PATH,
  FORECAST_CHANGE_PATH,
  CHANGES_HEADING,
  instructionIn,
  FORECAST_DECISION_PATH,
  FORECAST_REVIEW_PATH,
  ChangeDecision,
  CHANGE_LABEL,
  NOTE_MAX,
  REPLY_MAX,
  REVIEWER_MAX,
  REVIEW_TURNS,
  ReviewProblem,
  ReviewRole,
  type DayNote,
  ChangeStage,
  type ForecastChange,
} from '../shared/forecastReview'
import { OutlookKind } from '../shared/outlook'
import { TrackStatus } from '../shared/track'
import { OpenChance, RULES_IN_WORDS } from '../shared/trackDrying'
import { handle, type Env } from './api'
import { NotWaiting, type GitHub, type Issue } from './github'
import type { Review, Reviewer } from './review'
import { fakeD1 } from './testing/fakeD1'

const SITE = 'http://localhost:5173'
/** GitHub as the tests start it. */
const CHANGE_GITHUB = (): GitHub => ({
  file: async () => ({ url: 'https://github.com/example/issues/7' }),
  changes: async () => [CHANGE],
  decide: async () => ({ stage: ChangeStage.DEPLOYING }),
  pullsOpened: async () => [],
})

const errorOf = async (response: Response) =>
  ((await response.json()) as { error: string }).error
const noteOf = async (response: Response) =>
  ((await response.json()) as DayNote).note
// Noon at the track on Monday, December 14, 2026.
const NOW = new Date('2026-12-14T18:00:00Z')

let env: Env
let reviews: Review[]
let reviewer: Reviewer | undefined
let issues: Issue[]
let github: GitHub | undefined
const CHANGE: ForecastChange = {
  number: 7,
  title: 'Forecast change agreed Mon, Dec 14',
  url: 'https://github.com/example/issues/7',
  pullUrl: 'https://github.com/example/pulls?q=7',
  stage: ChangeStage.TESTING,
  openedAt: '2026-12-14T17:12:41Z',
  updatedAt: '2026-12-14T17:40:00Z',
  instruction: null,
  summary: null,
}
/** The decisions sent to GitHub. */
let decided: [number, ChangeDecision][]
beforeEach(() => {
  issues = []
  github = {
    file: async (issue) => {
      issues.push(issue)
      return { url: 'https://github.com/example/issues/7' }
    },
    changes: async () => [CHANGE],
    decide: async (number, decision) => {
      decided.push([number, decision])
      return { stage: ChangeStage.DEPLOYING }
    },
    pullsOpened: async () => [],
  }
  decided = []
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
  reviews = []
  reviewer = async (review) => {
    reviews.push(review)
    return 'Count sunshine: Dec 14 dried by noon.'
  }
})

const call = (path: string, body?: unknown) =>
  handle(
    new Request(
      SITE + path,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: SITE },
            body: JSON.stringify(body),
          },
    ),
    env,
    {
      now: () => NOW,
      weather: async () => null,
      review: reviewer,
      github,
    },
  )

describe("the operator's note on a day (user, 2026-12-14)", () => {
  it("keeps today's note, trimmed, and gives it back", async () => {
    expect(await (await call(DAY_NOTE_PATH)).json()).toEqual({
      date: '2026-12-14',
      note: null,
    })
    const saved = await call(DAY_NOTE_PATH, {
      date: '2026-12-14',
      note: "  Rain enough to close, but the sun's out. It's fine. ",
    })
    expect(saved.status).toBe(200)
    expect(await saved.json()).toEqual({
      date: '2026-12-14',
      note: "Rain enough to close, but the sun's out. It's fine.",
    })
    expect(await (await call(DAY_NOTE_PATH)).json()).toEqual({
      date: '2026-12-14',
      note: "Rain enough to close, but the sun's out. It's fine.",
    })
  })

  it('changes a note, and takes it away when emptied', async () => {
    await call(DAY_NOTE_PATH, { date: '2026-12-14', note: 'Wet' })
    await call(DAY_NOTE_PATH, { date: '2026-12-14', note: 'Dry after all' })
    expect(await noteOf(await call(DAY_NOTE_PATH))).toBe('Dry after all')
    const gone = await call(DAY_NOTE_PATH, { date: '2026-12-14', note: ' ' })
    expect(await gone.json()).toEqual({ date: '2026-12-14', note: null })
    expect(await noteOf(await call(DAY_NOTE_PATH))).toBeNull()
  })

  it('takes a note on an earlier day, but not a later one or one too old', async () => {
    expect(
      (await call(DAY_NOTE_PATH, { date: '2026-12-12', note: 'Soggy' })).status,
    ).toBe(200)
    for (const date of ['2026-12-15', '2026-09-01', 'today', '2026-02-30']) {
      const turned = await call(DAY_NOTE_PATH, { date, note: 'Hmm' })
      expect(turned.status).toBe(400)
      expect(await errorOf(turned)).toBe(ReviewProblem.BAD_DATE)
    }
  })

  it('takes a note on the oldest day the review reads, and not the day before it', async () => {
    // Today and the 89 days before it: September 16 on.
    expect(
      (await call(DAY_NOTE_PATH, { date: '2026-09-16', note: 'Dry' })).status,
    ).toBe(200)
    expect(
      (await call(DAY_NOTE_PATH, { date: '2026-09-15', note: 'Dry' })).status,
    ).toBe(400)
  })

  it('turns away a note too long', async () => {
    const turned = await call(DAY_NOTE_PATH, {
      date: '2026-12-14',
      note: 'x'.repeat(NOTE_MAX + 1),
    })
    expect(turned.status).toBe(400)
    expect(await errorOf(turned)).toBe(ReviewProblem.NOTE_TOO_LONG)
  })
})

/** A day's log row, as the morning check keeps it. */
const dayRow = (date: string, over: Record<string, unknown> = {}) => {
  const row = {
    day_date: date,
    rain_in: 0.42,
    night_rain_in: 0.3,
    high_f: 61,
    sun_hours: 7.2,
    wind_mph: 14,
    chance: OpenChance.LIKELY_CLOSED,
    why: 'Rain overnight.',
    ahead_forecast: OutlookKind.WET,
    ...over,
  }
  const keys = Object.keys(row)
  return env.DB.prepare(
    `INSERT INTO track_day (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
  )
    .bind(...Object.values(row))
    .run()
}

const setStatus = (status: TrackStatus, at: string) =>
  env.DB.prepare(
    'INSERT INTO status_change (status, changed_at, changed_by) VALUES (?, ?, ?)',
  )
    .bind(status, at, 'operator@example.com')
    .run()
const opened = (at: string) => setStatus(TrackStatus.OPEN, at)

describe('suggestions for the forecast rules (user, 2026-12-14)', () => {
  it('gives Claude the rules, the days with their notes, and asks for suggestions', async () => {
    await dayRow('2026-12-13')
    await opened('2026-12-13T15:00:00Z')
    await call(DAY_NOTE_PATH, { date: '2026-12-13', note: "Sun's out, fine." })
    // A note on a day the morning check never logged still counts.
    await call(DAY_NOTE_PATH, { date: '2026-12-10', note: 'Puddles all day.' })
    const response = await call(FORECAST_REVIEW_PATH, { turns: [] })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      text: 'Count sunshine: Dec 14 dried by noon.',
    })
    expect(reviews).toHaveLength(1)
    const [{ rules, days, turns }] = reviews
    expect(rules).toBe(RULES_IN_WORDS)
    expect(turns).toEqual([])
    const lines = days.split('\n')
    expect(lines[0]).toMatch(
      /^Thu, Dec 10: rain not known.*"Puddles all day."$/,
    )
    expect(lines[1]).toContain('Sun, Dec 13: rain 0.42 in (0.3 in overnight)')
    expect(lines[1]).toContain('7.2 hours of sun, wind up to 14 mph')
    expect(lines[1]).toContain(`what happened: ${Happened.OPEN}`)
    expect(lines[1]).toContain(`operator's note: "Sun's out, fine."`)
    expect(lines).toHaveLength(2)
  })

  it('leaves out the days the track was closed for work (user, 2026-12-15)', async () => {
    await dayRow('2026-12-12')
    await dayRow('2026-12-13')
    await setStatus(TrackStatus.CLOSED_TRACK_WORK, '2026-12-12T15:00:00Z')
    // Reopened that afternoon, so the 13th starts open.
    await setStatus(TrackStatus.OPEN, '2026-12-12T22:00:00Z')
    // Even a note on that day: it's about the work, not the weather.
    await call(DAY_NOTE_PATH, { date: '2026-12-12', note: 'Moving dirt.' })
    await call(FORECAST_REVIEW_PATH, { turns: [] })
    const [{ days }] = reviews
    expect(days).not.toContain('Dec 12')
    expect(days).not.toContain('Moving dirt.')
    expect(days.split('\n')).toHaveLength(1)
    expect(days).toContain(`Sun, Dec 13`)
  })

  it('carries the conversation on', async () => {
    const turns = [
      { role: ReviewRole.REVIEWER, text: 'Count sunshine.' },
      { role: ReviewRole.OPERATOR, text: 'What about wind?' },
    ]
    expect((await call(FORECAST_REVIEW_PATH, { turns })).status).toBe(200)
    expect(reviews[0].turns).toEqual(turns)
  })

  it('says so when Claude lists more changes than fit, rather than cut the list', async () => {
    reviewer = async () =>
      `Here.\n\n${CHANGES_HEADING}\n\n- ${'y'.repeat(REVIEWER_MAX)}`
    const turned = await call(FORECAST_REVIEW_PATH, { turns: [] })
    expect(turned.status).toBe(502)
    expect(await errorOf(turned)).toBe(ReviewProblem.LIST_TOO_LONG)
  })

  it("keeps Claude's long answer short enough for the conversation to go on", async () => {
    reviewer = async () => 'Try this.\n\n' + 'x'.repeat(REVIEWER_MAX)
    const { text } = (await (
      await call(FORECAST_REVIEW_PATH, { turns: [] })
    ).json()) as { text: string }
    expect(text.length).toBeLessThanOrEqual(REVIEWER_MAX)
    // The longest conversation, every turn at its longest, still goes.
    const turns = Array.from({ length: REVIEW_TURNS }, (_, i) =>
      i % 2
        ? { role: ReviewRole.OPERATOR, text: '"'.repeat(REPLY_MAX) }
        : { role: ReviewRole.REVIEWER, text: '"'.repeat(REVIEWER_MAX) },
    )
    expect((await call(FORECAST_REVIEW_PATH, { turns })).status).toBe(200)
  })

  it('turns away a conversation out of order', async () => {
    const turned = await call(FORECAST_REVIEW_PATH, {
      turns: [{ role: ReviewRole.OPERATOR, text: 'Change it all' }],
    })
    expect(turned.status).toBe(400)
    expect(await errorOf(turned)).toBe(ReviewProblem.BAD_TURNS)
    expect(reviews).toEqual([])
  })

  it("says so when Claude isn't set up, or doesn't answer", async () => {
    reviewer = undefined
    const off = await call(FORECAST_REVIEW_PATH, { turns: [] })
    expect(off.status).toBe(503)
    expect(await errorOf(off)).toBe(ReviewProblem.NOT_SET_UP)
    reviewer = async () => {
      throw new Error('Timed out')
    }
    const failed = await call(FORECAST_REVIEW_PATH, { turns: [] })
    expect(failed.status).toBe(502)
    expect(await errorOf(failed)).toBe(ReviewProblem.FAILED)
  })

  it('is for the admin only', async () => {
    env.DEV_ADMIN_EMAIL = undefined
    expect((await call(FORECAST_REVIEW_PATH, { turns: [] })).status).toBe(403)
    expect((await call(DAY_NOTE_PATH)).status).toBe(403)
    expect(reviews).toEqual([])
  })
})

describe('a change agreed, sent to GitHub to be made (user, 2026-12-14)', () => {
  const CHANGES = '- Close the track at 0.25 in on sunny days.'
  /** What comes before a list of changes in Claude's answer. */
  const LIST = `\n\n${CHANGES_HEADING}\n\n`
  const agreed = [
    { role: ReviewRole.REVIEWER, text: 'Count sunshine.' },
    { role: ReviewRole.OPERATOR, text: 'Yes, make it.' },
    { role: ReviewRole.REVIEWER, text: `Done.${LIST}${CHANGES}` },
  ]

  it('files the changes listed and the conversation as an issue, and says where', async () => {
    const filed = await call(FORECAST_CHANGE_PATH, { turns: agreed })
    expect(filed.status).toBe(200)
    expect(await filed.json()).toEqual({
      url: 'https://github.com/example/issues/7',
    })
    expect(issues).toHaveLength(1)
    expect(issues[0].labels).toEqual([CHANGE_LABEL])
    expect(issues[0].body).toContain('Yes, make it.')
    expect(instructionIn(issues[0].body)).toBe(CHANGES)
  })

  it('turns away a conversation with no changes listed', async () => {
    const turned = await call(FORECAST_CHANGE_PATH, {
      turns: [{ role: ReviewRole.REVIEWER, text: 'Count sunshine?' }],
    })
    expect(turned.status).toBe(400)
    expect(await errorOf(turned)).toBe(ReviewProblem.NO_CHANGES)
    expect(issues).toEqual([])
  })

  it('files the longest conversation, every turn at its longest', async () => {
    const turns = Array.from({ length: REVIEW_TURNS + 1 }, (_, i) =>
      i % 2
        ? { role: ReviewRole.OPERATOR, text: '"'.repeat(REPLY_MAX) }
        : {
            role: ReviewRole.REVIEWER,
            text: `${LIST.trimStart()}- ${'"'.repeat(REVIEWER_MAX - LIST.trimStart().length - 2)}`,
          },
    )
    expect(turns[0].text).toHaveLength(REVIEWER_MAX)
    expect((await call(FORECAST_CHANGE_PATH, { turns })).status).toBe(200)
  })

  it("turns away a conversation that doesn't end on Claude", async () => {
    const turned = await call(FORECAST_CHANGE_PATH, {
      turns: agreed.slice(0, 2),
    })
    expect(turned.status).toBe(400)
    expect(await errorOf(turned)).toBe(ReviewProblem.BAD_TURNS)
    expect(issues).toEqual([])
  })

  it("says so when GitHub isn't set up, or doesn't take it", async () => {
    github = undefined
    const off = await call(FORECAST_CHANGE_PATH, { turns: agreed })
    expect(off.status).toBe(503)
    expect(await errorOf(off)).toBe(ReviewProblem.NOT_SET_UP)
    github = {
      ...CHANGE_GITHUB(),
      file: async () => {
        throw new Error('Bad credentials')
      },
    }
    const failed = await call(FORECAST_CHANGE_PATH, { turns: agreed })
    expect(failed.status).toBe(502)
    expect(await errorOf(failed)).toBe(ReviewProblem.NOT_FILED)
  })

  it('only takes a change from the admin', async () => {
    const response = await handle(
      new Request(SITE + FORECAST_CHANGE_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: SITE },
        body: JSON.stringify({ turns: agreed }),
      }),
      { DB: fakeD1() } as Env,
      { now: () => NOW, github },
    )
    expect(response.status).toBe(403)
    expect(issues).toEqual([])
  })
})

describe('following the changes sent (user, 2026-12-14)', () => {
  it('gives the newest changes, each at its stage', async () => {
    const response = await call(FORECAST_CHANGE_PATH)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ changes: [CHANGE] })
  })

  it("says so when GitHub isn't set up, or can't be read", async () => {
    github = undefined
    const off = await call(FORECAST_CHANGE_PATH)
    expect(off.status).toBe(503)
    expect(await errorOf(off)).toBe(ReviewProblem.NOT_SET_UP)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    github = {
      ...CHANGE_GITHUB(),
      changes: async () => {
        throw new Error('Down')
      },
    }
    const failed = await call(FORECAST_CHANGE_PATH)
    expect(failed.status).toBe(502)
    expect(await errorOf(failed)).toBe(ReviewProblem.NOT_FOLLOWED)
  })

  it('only shows them to the admin', async () => {
    const response = await handle(
      new Request(SITE + FORECAST_CHANGE_PATH),
      { DB: fakeD1() } as Env,
      { now: () => NOW, github },
    )
    expect(response.status).toBe(403)
  })
})

describe("the operator's decision, from the admin page (user, 2026-12-14)", () => {
  it('tells GitHub, and gives the stage the change moves to', async () => {
    const response = await call(FORECAST_DECISION_PATH, {
      number: 7,
      decision: ChangeDecision.APPROVE,
    })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ stage: ChangeStage.DEPLOYING })
    expect(decided).toEqual([[7, ChangeDecision.APPROVE]])
  })

  it.each([
    [{ number: 7, decision: 'merge' }],
    [{ number: '7', decision: ChangeDecision.APPROVE }],
    [{ number: 0, decision: ChangeDecision.TURN_DOWN }],
    [{ number: 1.5, decision: ChangeDecision.TURN_DOWN }],
    [{ decision: ChangeDecision.APPROVE }],
  ])("refuses a decision it can't read: %j", async (body) => {
    const response = await call(FORECAST_DECISION_PATH, body)
    expect(response.status).toBe(400)
    expect(await errorOf(response)).toBe(ReviewProblem.BAD_DECISION)
    expect(decided).toEqual([])
  })

  it("says so when the change isn't waiting, GitHub fails, or isn't set up", async () => {
    const decision = { number: 7, decision: ChangeDecision.TURN_DOWN }
    github = {
      ...CHANGE_GITHUB(),
      decide: async () => {
        throw new NotWaiting()
      },
    }
    const late = await call(FORECAST_DECISION_PATH, decision)
    expect(late.status).toBe(409)
    expect(await errorOf(late)).toBe(ReviewProblem.NOT_WAITING)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    github = {
      ...CHANGE_GITHUB(),
      decide: async () => {
        throw new Error('Down')
      },
    }
    const failed = await call(FORECAST_DECISION_PATH, decision)
    expect(failed.status).toBe(502)
    expect(await errorOf(failed)).toBe(ReviewProblem.NOT_DECIDED)
    github = undefined
    const off = await call(FORECAST_DECISION_PATH, decision)
    expect(off.status).toBe(503)
    expect(await errorOf(off)).toBe(ReviewProblem.NOT_SET_UP)
  })

  it('only takes a decision from the admin, sent', async () => {
    const outsider = await handle(
      new Request(SITE + FORECAST_DECISION_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: SITE },
        body: JSON.stringify({ number: 7, decision: ChangeDecision.APPROVE }),
      }),
      { DB: fakeD1() } as Env,
      { now: () => NOW, github },
    )
    expect(outsider.status).toBe(403)
    expect((await call(FORECAST_DECISION_PATH)).status).toBe(405)
    expect(decided).toEqual([])
  })
})
