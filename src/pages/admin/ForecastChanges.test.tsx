// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ChangeStage,
  FORECAST_CHANGE_PATH,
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
})

/** What GitHub says each time the page looks, in turn; the last repeats. */
let replies: (ForecastChange[] | string)[]
let looks: number

beforeEach(() => {
  looks = 0
  vi.stubGlobal('fetch', async (path: string) => {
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
    expect(await screen.findByText('Forecast change 7')).toBeTruthy()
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
    const approve = await screen.findByRole('link', {
      name: ChangeWords.APPROVE,
    })
    expect(approve.getAttribute('href')).toBe(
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
    render(<ForecastChanges sent={null} lookEvery={10} />)
    await screen.findByRole('link', { name: ChangeWords.APPROVE })
    await pause(60)
    expect(looks).toBe(1)
    await vi.waitFor(() =>
      expect(stageNow()?.textContent).toBe(STAGE_WORDS[ChangeStage.DEPLOYING]),
    )
  })

  it('looks at once on coming back, in place of the look it was waiting for', async () => {
    // Waiting on the operator: the next look is 12 × 40 = 480 ms away.
    replies = [[change(ChangeStage.APPROVING)]]
    render(<ForecastChanges sent={null} lookEvery={40} />)
    await screen.findByRole('link', { name: ChangeWords.APPROVE })
    await pause(100)
    hide(true)
    hide(false)
    await vi.waitFor(() => expect(looks).toBe(2))
    // Past when the first wait would have ended, before the new one does.
    await pause(400)
    expect(looks).toBe(2)
  })

  it('stops looking while the page is hidden, and looks at once when shown', async () => {
    replies = [[change(ChangeStage.DEVELOPING)]]
    render(<ForecastChanges sent={null} lookEvery={10} />)
    await screen.findByText('Forecast change 7')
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
    const item = await screen.findByText('Forecast change 8')
    expect(within(item.closest('li')!).getByText('Planning')).toBeTruthy()
  })
})
