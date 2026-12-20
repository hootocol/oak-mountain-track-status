// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CHANGES_HEADING,
  FORECAST_CHANGE_PATH,
  FORECAST_REVIEW_PATH,
  REVIEW_TURNS,
  ReviewProblem,
  ReviewRole,
  type ReviewTurn,
} from '../../../shared/forecastReview'
import { ForecastReview } from './ForecastReview'
import { ReviewWords } from './reviewWords'

let asked: ReviewTurn[][]
let answers: string[]
let refuse: string | null
let filed: ReviewTurn[][]
let refuseChange: string | null
let followed: number

beforeEach(() => {
  asked = []
  answers = ['Count sunshine: Dec 14 dried by noon.', 'Wind helps too.']
  refuse = null
  filed = []
  refuseChange = null
  followed = 0
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    if (path === FORECAST_CHANGE_PATH && init.method !== 'POST') {
      followed++
      return Response.json({ changes: [] })
    }
    if (path === FORECAST_CHANGE_PATH) {
      filed.push(JSON.parse(String(init.body)).turns)
      if (refuseChange)
        return Response.json({ error: refuseChange }, { status: 502 })
      return Response.json({ url: 'https://github.com/example/issues/7' })
    }
    expect(path).toBe(FORECAST_REVIEW_PATH)
    asked.push(JSON.parse(String(init.body)).turns)
    if (refuse) return Response.json({ error: refuse }, { status: 503 })
    return Response.json({ text: answers.shift() ?? 'More.' })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const start = () =>
  userEvent.click(screen.getByRole('button', { name: ReviewWords.SUGGEST }))

const reply = async (text: string) => {
  await userEvent.type(screen.getByLabelText(ReviewWords.REPLY), text)
  await userEvent.click(screen.getByRole('button', { name: ReviewWords.SEND }))
}

const SUNNY_WORDS = 'Close at 0.25 in on sunny days (was 0.15 in).'
const WINDY_WORDS = 'Close at 0.25 in on windy days too.'
const SUNNY = `- ${SUNNY_WORDS}`
const BOTH = `${SUNNY}\n- ${WINDY_WORDS}`
/** Claude's answer, ending on its running list of changes. */
const listing = (answer: string, changes: string) =>
  `${answer}\n\n${CHANGES_HEADING}\n\n${changes}`

describe('suggestions for the forecast (user, 2026-12-14)', () => {
  it('asks for suggestions, then carries the conversation on', async () => {
    render(<ForecastReview />)
    await start()
    expect(
      await screen.findByText('Count sunshine: Dec 14 dried by noon.'),
    ).toBeTruthy()
    expect(asked).toEqual([[]])
    await userEvent.type(
      screen.getByLabelText(ReviewWords.REPLY),
      'What about wind?',
    )
    await userEvent.click(
      screen.getByRole('button', { name: ReviewWords.SEND }),
    )
    expect(await screen.findByText('Wind helps too.')).toBeTruthy()
    expect(asked[1]).toEqual([
      {
        role: ReviewRole.REVIEWER,
        text: 'Count sunshine: Dec 14 dried by noon.',
      },
      { role: ReviewRole.OPERATOR, text: 'What about wind?' },
    ])
    expect(screen.getByText('What about wind?')).toBeTruthy()
    expect(
      (screen.getByLabelText(ReviewWords.REPLY) as HTMLTextAreaElement).value,
    ).toBe('')
  })

  it("keeps the reply when it couldn't be sent, and says why", async () => {
    render(<ForecastReview />)
    await start()
    await screen.findByText('Count sunshine: Dec 14 dried by noon.')
    refuse = ReviewProblem.FAILED
    await userEvent.type(screen.getByLabelText(ReviewWords.REPLY), 'And wind?')
    await userEvent.click(
      screen.getByRole('button', { name: ReviewWords.SEND }),
    )
    expect(await screen.findByText(ReviewProblem.FAILED)).toBeTruthy()
    expect(
      (screen.getByLabelText(ReviewWords.REPLY) as HTMLTextAreaElement).value,
    ).toBe('And wind?')
    expect(screen.queryByText('And wind?', { selector: 'p' })).toBeNull()
  })

  it("says so when suggestions aren't set up", async () => {
    refuse = ReviewProblem.NOT_SET_UP
    render(<ForecastReview />)
    await start()
    expect(await screen.findByText(ReviewProblem.NOT_SET_UP)).toBeTruthy()
  })

  it('starts again, and asks to once the conversation is as long as it goes', async () => {
    answers = []
    render(<ForecastReview />)
    await start()
    await screen.findByText('More.')
    for (let turn = 2; turn <= REVIEW_TURNS; turn += 2) {
      // Set and sent straight, not typed: this is about the length, and
      // ten replies through user-event take seconds on a busy machine.
      // First, as the operator would, wait for the last answer to be in.
      const box = screen.getByLabelText(ReviewWords.REPLY)
      await vi.waitFor(() => expect(box).not.toHaveAttribute('readonly'))
      fireEvent.change(box, { target: { value: 'Go on' } })
      fireEvent.click(screen.getByRole('button', { name: ReviewWords.SEND }))
      await vi.waitFor(() => expect(asked).toHaveLength(turn / 2 + 1))
    }
    await screen.findAllByText('More.')
    expect(screen.queryByLabelText(ReviewWords.REPLY)).toBeNull()
    expect(screen.getByText(ReviewWords.TOO_LONG)).toBeTruthy()
    await userEvent.click(
      screen.getByRole('button', { name: ReviewWords.START_AGAIN }),
    )
    expect(screen.queryByText('More.')).toBeNull()
    expect(
      screen.getByRole('button', { name: ReviewWords.SUGGEST }),
    ).toBeTruthy()
  })

  // The running list of changes, deployed when it looks right to the
  // operator (user, 2026-12-14).
  it('shows nothing to deploy until Claude lists a change', async () => {
    render(<ForecastReview />)
    await start()
    await screen.findByText('Count sunshine: Dec 14 dried by noon.')
    expect(screen.getByText(ReviewWords.NO_CHANGES_YET)).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: ReviewWords.DEPLOY }),
    ).toBeNull()
  })

  it('shows the changes as Claude lists them, apart from its answer, and updates them with each answer', async () => {
    answers = [listing('Sun dries it.', SUNNY), listing('Wind too.', BOTH)]
    render(<ForecastReview />)
    await start()
    expect(await screen.findByText('Sun dries it.')).toBeTruthy()
    const list = () =>
      within(screen.getByRole('list', { name: ReviewWords.CHANGES_TITLE }))
        .getAllByRole('listitem')
        .map((item) => item.textContent)
    expect(list()).toEqual([SUNNY_WORDS])
    // The list shows once, under the conversation, not in Claude's answer.
    expect(screen.getAllByText(SUNNY_WORDS)).toHaveLength(1)
    await reply('And windy days.')
    await screen.findByText('Wind too.')
    expect(list()).toEqual([SUNNY_WORDS, WINDY_WORDS])
  })

  it('deploys the changes listed, and links to them', async () => {
    answers = [listing('Sun dries it.', SUNNY)]
    render(<ForecastReview />)
    await start()
    await screen.findByText('Sun dries it.')
    expect(screen.getByText(ReviewWords.DEPLOY_HINT)).toBeTruthy()
    await userEvent.click(
      screen.getByRole('button', { name: ReviewWords.DEPLOY }),
    )
    const link = await screen.findByRole('link', { name: ReviewWords.SEE })
    expect(link.getAttribute('href')).toBe(
      'https://github.com/example/issues/7',
    )
    expect(screen.getByText(ReviewWords.SENT)).toBeTruthy()
    // The changes below look again at once, to show the new one.
    await vi.waitFor(() => expect(followed).toBe(2))
    expect(filed).toEqual([
      [{ role: ReviewRole.REVIEWER, text: listing('Sun dries it.', SUNNY) }],
    ])
    // Sent once: the button goes.
    expect(
      screen.queryByRole('button', { name: ReviewWords.DEPLOY }),
    ).toBeNull()
  })

  it("says why the changes couldn't be sent, and lets them be tried again", async () => {
    answers = [listing('Sun dries it.', SUNNY)]
    render(<ForecastReview />)
    await start()
    await screen.findByText('Sun dries it.')
    refuseChange = ReviewProblem.NOT_FILED
    await userEvent.click(
      screen.getByRole('button', { name: ReviewWords.DEPLOY }),
    )
    expect(await screen.findByText(ReviewProblem.NOT_FILED)).toBeTruthy()
    expect(
      screen.getByRole('button', { name: ReviewWords.DEPLOY }),
    ).toBeTruthy()
  })

  it('offers to deploy again once the list changes', async () => {
    answers = [listing('Sun dries it.', SUNNY), listing('Wind too.', BOTH)]
    render(<ForecastReview />)
    await start()
    await screen.findByText('Sun dries it.')
    await userEvent.click(
      screen.getByRole('button', { name: ReviewWords.DEPLOY }),
    )
    await screen.findByRole('link', { name: ReviewWords.SEE })
    await reply('And windy days.')
    await screen.findByText('Wind too.')
    expect(screen.queryByRole('link', { name: ReviewWords.SEE })).toBeNull()
    expect(
      screen.getByRole('button', { name: ReviewWords.DEPLOY }),
    ).toBeTruthy()
  })

  // Review, 2026-12-14: one tap away from sending the same changes twice.
  it("doesn't offer the same list again after another answer", async () => {
    answers = [listing('Sun dries it.', SUNNY), 'It dries by noon.']
    render(<ForecastReview />)
    await start()
    await screen.findByText('Sun dries it.')
    await userEvent.click(
      screen.getByRole('button', { name: ReviewWords.DEPLOY }),
    )
    await screen.findByRole('link', { name: ReviewWords.SEE })
    await reply('How fast?')
    await screen.findByText('It dries by noon.')
    expect(screen.getByRole('link', { name: ReviewWords.SEE })).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: ReviewWords.DEPLOY }),
    ).toBeNull()
  })
})
