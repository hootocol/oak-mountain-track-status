// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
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

beforeEach(() => {
  asked = []
  answers = ['Count sunshine: Dec 14 dried by noon.', 'Wind helps too.']
  refuse = null
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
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
      await userEvent.type(screen.getByLabelText(ReviewWords.REPLY), 'Go on')
      await userEvent.click(
        screen.getByRole('button', { name: ReviewWords.SEND }),
      )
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
})
