// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CHANGE_STALL_MS,
  ChangeDecision,
  ChangeStage,
  FORECAST_CHANGE_PATH,
  FORECAST_DECISION_PATH,
  ReviewProblem,
  type ForecastChange,
} from '../../../shared/forecastReview'
import { ForecastChanges } from './ForecastChanges'
import { ChangeWords, STAGE_WORDS } from './reviewWords'

const SENT = 'https://github.com/example/issues/8'

const change = (stage: ChangeStage, number = 7): ForecastChange => ({
  number,
  title: `Forecast change ${number}`,
  url: `https://github.com/example/issues/${number}`,
  pullUrl: `https://github.com/example/pulls?q=${number}`,
  stage,
  openedAt: '2026-12-14T17:12:41Z',
  // Just now: moving along.
  updatedAt: new Date().toISOString(),
  instruction: null,
  summary: null,
})

/** What GitHub says each time the page looks, in turn; the last repeats. */
let replies: (ForecastChange[] | string)[]
let looks: number
/** The decisions sent, and what the site answers them. */
let decisions: unknown[]
let decided: Response | null
/** What GitHub says once a decision is sent, if it changes. */
let afterDecision: ForecastChange[] | null

beforeEach(() => {
  looks = 0
  decisions = []
  decided = null
  afterDecision = null
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    if (path === FORECAST_DECISION_PATH) {
      expect(init.method).toBe('POST')
      decisions.push(JSON.parse(String(init.body)))
      if (afterDecision) replies = [afterDecision]
      return decided ?? Response.json({ stage: ChangeStage.DEPLOYING })
    }
    expect(path).toBe(FORECAST_CHANGE_PATH)
    const said = replies[Math.min(looks++, replies.length - 1)]
    return typeof said === 'string'
      ? Response.json({ error: said }, { status: 502 })
      : Response.json({ changes: said })
  })
})
afterEach(() => {
  cleanup()
  hide(false)
  vi.unstubAllGlobals()
})

/** Hides the page, or shows it again, as switching tabs or apps does. */
function hide(hidden: boolean) {
  Object.defineProperty(document, 'hidden', {
    configurable: true,
    value: hidden,
  })
  document.dispatchEvent(new Event('visibilitychange'))
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

const stageNow = () =>
  screen
    .getAllByRole('listitem')
    .find((item) => item.getAttribute('aria-current') === 'step')

describe('changes, followed live (user, 2026-12-14)', () => {
  it('shows each change at its stage: those before done, those after ahead', async () => {
    replies = [[change(ChangeStage.TESTING)]]
    render(<ForecastChanges sent={null} lookEvery={10} />)
    expect(await screen.findByText('Forecast change #7')).toBeTruthy()
    expect(stageNow()?.textContent).toBe(STAGE_WORDS[ChangeStage.TESTING])
    const developed = screen.getByText(STAGE_WORDS[ChangeStage.DEVELOPING])
    expect(developed.className).toContain('stage--done')
    expect(developed.textContent).toBe(
      `${STAGE_WORDS[ChangeStage.DEVELOPING]}${ChangeWords.STAGE_DONE}`,
    )
    expect(
      screen.getByText(STAGE_WORDS[ChangeStage.DEPLOYING]).className,
    ).toContain('stage--ahead')
  })

  it('looks again while a change is going, moving it on, and stops once it is done', async () => {
    replies = [
      [change(ChangeStage.DEVELOPING)],
      [change(ChangeStage.APPROVING)],
      [change(ChangeStage.DONE)],
    ]
    render(<ForecastChanges sent={null} lookEvery={10} />)
    const code = await screen.findByRole('link', {
      name: ChangeWords.SEE_CHANGE,
    })
    expect(code.getAttribute('href')).toBe(
      'https://github.com/example/pulls?q=7',
    )
    expect(await screen.findByText(ChangeWords.DONE)).toBeTruthy()
    expect(stageNow()).toBeUndefined()
    // Read out once: "Done", not "Done, done".
    expect(screen.getByText(STAGE_WORDS[ChangeStage.DONE]).textContent).toBe(
      STAGE_WORDS[ChangeStage.DONE],
    )
    const done = looks
    await pause(60)
    expect(looks).toBe(done)
  })

  it('looks less often while a change waits on the operator', async () => {
    replies = [[change(ChangeStage.APPROVING)], [change(ChangeStage.DEPLOYING)]]
    // Waiting on the operator: the next look is 12 × 100 = 1.2 s away.
    render(<ForecastChanges sent={null} lookEvery={100} />)
    await screen.findByRole('button', { name: ChangeWords.APPROVE })
    await pause(300)
    expect(looks).toBe(1)
    await vi.waitFor(
      () =>
        expect(stageNow()?.textContent).toBe(
          STAGE_WORDS[ChangeStage.DEPLOYING],
        ),
      { timeout: 3000 },
    )
  })

  it('looks at once on coming back, in place of the look it was waiting for', async () => {
    // Waiting on the operator: the next look is 12 × 40 = 480 ms away.
    replies = [[change(ChangeStage.APPROVING)]]
    render(<ForecastChanges sent={null} lookEvery={40} />)
    await screen.findByRole('button', { name: ChangeWords.APPROVE })
    await pause(100)
    hide(true)
    hide(false)
    await vi.waitFor(() => expect(looks).toBe(2))
    // Past when the first wait would have ended, before the new one does.
    await pause(400)
    expect(looks).toBe(2)
  })

  it("looks less often at a change that hasn't moved in hours", async () => {
    const stuck = new Date(Date.now() - CHANGE_STALL_MS - 1000).toISOString()
    replies = [[{ ...change(ChangeStage.DEPLOYING), updatedAt: stuck }]]
    render(<ForecastChanges sent={null} lookEvery={10} />)
    await screen.findByText('Forecast change #7')
    await pause(60)
    expect(looks).toBe(1)
  })

  it('stops looking while the page is hidden, and looks at once when shown', async () => {
    replies = [[change(ChangeStage.DEVELOPING)]]
    render(<ForecastChanges sent={null} lookEvery={10} />)
    await screen.findByText('Forecast change #7')
    hide(true)
    await pause(40)
    const hidden = looks
    await pause(60)
    expect(looks).toBe(hidden)
    replies = [[change(ChangeStage.TESTING)]]
    hide(false)
    await vi.waitFor(() =>
      expect(stageNow()?.textContent).toBe(STAGE_WORDS[ChangeStage.TESTING]),
    )
    // Nothing was waiting to look: being shown is what looked again.
    expect(looks).toBeGreaterThan(hidden)
  })

  it('says a change stopped, with where to see why', async () => {
    replies = [[change(ChangeStage.STOPPED)]]
    render(<ForecastChanges sent={null} lookEvery={10} />)
    const why = await screen.findByRole('link', { name: ChangeWords.STOPPED })
    expect(why.getAttribute('href')).toBe('https://github.com/example/issues/7')
    expect(screen.queryByText(STAGE_WORDS[ChangeStage.PLANNING])).toBeNull()
  })

  // Clear what's going to be deployed, and why one stopped (user, 2026-12-14).
  it('says why a change stopped, when the workflow said', async () => {
    replies = [
      [
        {
          ...change(ChangeStage.STOPPED),
          summary: 'A newer release (v1.9.27) was made first.',
        },
      ],
    ]
    render(<ForecastChanges sent={null} lookEvery={10} />)
    expect(
      await screen.findByText('A newer release (v1.9.27) was made first.'),
    ).toBeTruthy()
    expect(screen.getByRole('link', { name: ChangeWords.STOPPED })).toBeTruthy()
  })

  it('shows on each change what the operator asked for', async () => {
    replies = [
      [
        {
          ...change(ChangeStage.TESTING),
          instruction: '- Close at 0.25 in on sunny days.\n- And windy days.',
        },
        change(ChangeStage.DONE, 6),
      ],
    ]
    render(<ForecastChanges sent={null} lookEvery={10} />)
    expect(await screen.findByText(ChangeWords.ASKED)).toBeTruthy()
    expect(screen.getByText('Close at 0.25 in on sunny days.')).toBeTruthy()
    expect(screen.getByText('And windy days.')).toBeTruthy()
    // An older change, without the list, says nothing of it.
    expect(screen.getAllByText(ChangeWords.ASKED)).toHaveLength(1)
  })

  // The link says what the change does, and when it was sent sits on its own
  // line (user, 2026-12-14).
  it('names each change by what it changes, with when it was sent below', async () => {
    replies = [
      [
        {
          ...change(ChangeStage.TESTING, 9),
          instruction: '- Close at 0.25 in on sunny days.\n- And windy days.',
        },
        { ...change(ChangeStage.TESTING, 8), instruction: '- Count wind.' },
        change(ChangeStage.DONE, 6),
      ],
    ]
    render(<ForecastChanges sent={null} lookEvery={10} />)
    const nine = await screen.findByRole('link', {
      name: 'Close at 0.25 in on sunny days. (+1 more)',
    })
    expect(nine.getAttribute('href')).toBe(
      'https://github.com/example/issues/9',
    )
    expect(screen.getByRole('link', { name: 'Count wind.' })).toBeTruthy()
    // An older change, without the list, goes by its number.
    expect(
      screen.getByRole('link', { name: 'Forecast change #6' }),
    ).toBeTruthy()
    // One change says it all; only a longer list is listed out.
    expect(screen.getAllByText(ChangeWords.ASKED)).toHaveLength(1)
    const when = nine.closest('li')!.querySelector('.change__when')!
    expect(when.tagName).toBe('P')
    expect(when.textContent).toMatch(/^Sent Mon, Dec 14, 2026, \d/)
  })

  it("keeps trying when GitHub can't be read, and says so", async () => {
    replies = [ReviewProblem.NOT_FOLLOWED, [change(ChangeStage.DONE)]]
    render(<ForecastChanges sent={null} lookEvery={10} />)
    expect(await screen.findByText(ReviewProblem.NOT_FOLLOWED)).toBeTruthy()
    expect(await screen.findByText(ChangeWords.DONE)).toBeTruthy()
    expect(screen.queryByText(ReviewProblem.NOT_FOLLOWED)).toBeNull()
  })

  it("shows nothing when there are none, or GitHub isn't set up", async () => {
    replies = [[]]
    const { container } = render(<ForecastChanges sent={null} lookEvery={10} />)
    await vi.waitFor(() => expect(looks).toBe(1))
    expect(container.textContent).toBe('')
    cleanup()
    replies = [ReviewProblem.NOT_SET_UP]
    looks = 0
    const off = render(<ForecastChanges sent={null} lookEvery={10} />)
    await vi.waitFor(() => expect(looks).toBe(1))
    await pause(40)
    expect(looks).toBe(1)
    expect(off.container.textContent).toBe('')
  })

  it('looks again at once when a change is sent, until GitHub lists it', async () => {
    replies = [[]]
    const { rerender } = render(<ForecastChanges sent={null} lookEvery={10} />)
    await vi.waitFor(() => expect(looks).toBe(1))
    replies = [[], [change(ChangeStage.PLANNING, 8)]]
    looks = 0
    rerender(<ForecastChanges sent={SENT} lookEvery={10} />)
    const item = await screen.findByText('Forecast change #8')
    expect(within(item.closest('li')!).getByText('Planning')).toBeTruthy()
  })

  it('shows what a change waiting on the operator does, from its summary', async () => {
    replies = [
      [
        {
          ...change(ChangeStage.APPROVING),
          summary: [
            '**What changed:**',
            '- **Closing limit:** 0.2 in on every day.',
            '- Sun and wind.',
            '',
            'Check the numbers.',
          ].join('\n'),
        },
      ],
    ]
    render(<ForecastChanges sent={null} lookEvery={10} />)
    const said = await screen.findByText('What changed:')
    expect(said.tagName).toBe('STRONG')
    const points = within(said.closest('.change__summary') as HTMLElement)
      .getAllByRole('listitem')
      .map((item) => item.textContent)
    expect(points).toEqual([
      'Closing limit: 0.2 in on every day.',
      'Sun and wind.',
    ])
    expect(screen.getByText('Check the numbers.')).toBeTruthy()
  })

  it("points to GitHub when there's no summary", async () => {
    replies = [[change(ChangeStage.APPROVING)]]
    render(<ForecastChanges sent={null} lookEvery={10} />)
    expect(await screen.findByText(ChangeWords.NO_SUMMARY)).toBeTruthy()
  })

  it.each([
    [ChangeDecision.APPROVE, ChangeWords.APPROVE, ChangeStage.DEPLOYING],
    [ChangeDecision.TURN_DOWN, ChangeWords.TURN_DOWN, ChangeStage.STOPPED],
  ])(
    '%s: tells the site, and moves the change on at once',
    async (decision, button, stage) => {
      replies = [[change(ChangeStage.APPROVING)]]
      // GitHub has it at the new stage once told.
      afterDecision = [change(stage)]
      decided = Response.json({ stage })
      render(<ForecastChanges sent={null} lookEvery={10} />)
      await userEvent.click(await screen.findByRole('button', { name: button }))
      await vi.waitFor(() =>
        expect(decisions).toEqual([{ number: 7, decision }]),
      )
      if (stage === ChangeStage.DEPLOYING)
        await vi.waitFor(() =>
          expect(stageNow()?.textContent).toBe(
            STAGE_WORDS[ChangeStage.DEPLOYING],
          ),
        )
      else
        expect(
          await screen.findByRole('link', { name: ChangeWords.STOPPED }),
        ).toBeTruthy()
      expect(
        screen.queryByRole('button', { name: ChangeWords.APPROVE }),
      ).toBeNull()
    },
  )

  it('looks again at once after a decision', async () => {
    replies = [[change(ChangeStage.APPROVING)]]
    render(<ForecastChanges sent={null} lookEvery={40} />)
    await userEvent.click(
      await screen.findByRole('button', { name: ChangeWords.APPROVE }),
    )
    // Not the 480 ms wait for a change waiting on the operator.
    await vi.waitFor(() => expect(looks).toBe(2), { timeout: 200 })
  })

  it("says why a decision didn't go through, and keeps the buttons", async () => {
    replies = [[change(ChangeStage.APPROVING)]]
    decided = Response.json(
      { error: ReviewProblem.NOT_DECIDED },
      { status: 502 },
    )
    render(<ForecastChanges sent={null} lookEvery={10} />)
    await userEvent.click(
      await screen.findByRole('button', { name: ChangeWords.APPROVE }),
    )
    expect(await screen.findByText(ReviewProblem.NOT_DECIDED)).toBeTruthy()
    expect(
      screen.getByRole('button', { name: ChangeWords.APPROVE }),
    ).toBeTruthy()
  })
})
