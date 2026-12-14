// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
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
      // Pasted, not typed key by key: ten replies typed are slow.
      await userEvent.click(screen.getByLabelText(ReviewWords.REPLY))
      await userEvent.paste('Go on')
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
    // Ten turns: slow when the whole suite runs at once.
  }, 15_000)

  // A change agreed is made by Claude Code on GitHub (user, 2026-12-14).
  it('sends the change agreed to GitHub, and links to it', async () => {
    render(<ForecastReview />)
    expect(screen.queryByRole('button', { name: ReviewWords.MAKE })).toBeNull()
    await start()
    await screen.findByText('Count sunshine: Dec 14 dried by noon.')
    expect(screen.getByText(ReviewWords.APPROVE)).toBeTruthy()
    await userEvent.click(
      screen.getByRole('button', { name: ReviewWords.MAKE }),
    )
    const link = await screen.findByRole('link', { name: ReviewWords.SEE })
    expect(link.getAttribute('href')).toBe(
      'https://github.com/example/issues/7',
    )
    expect(screen.getByText(ReviewWords.SENT)).toBeTruthy()
    // The changes below look again at once, to show the new one.
    await vi.waitFor(() => expect(followed).toBe(2))
    expect(filed).toEqual([
      [
        {
          role: ReviewRole.REVIEWER,
          text: 'Count sunshine: Dec 14 dried by noon.',
        },
      ],
    ])
    // Sent once: the button goes.
    expect(screen.queryByRole('button', { name: ReviewWords.MAKE })).toBeNull()
  })

  it("says why a change couldn't be sent, and lets it be tried again", async () => {
    render(<ForecastReview />)
    await start()
    await screen.findByText('Count sunshine: Dec 14 dried by noon.')
    refuseChange = ReviewProblem.NOT_FILED
    await userEvent.click(
      screen.getByRole('button', { name: ReviewWords.MAKE }),
    )
    expect(await screen.findByText(ReviewProblem.NOT_FILED)).toBeTruthy()
    expect(screen.getByRole('button', { name: ReviewWords.MAKE })).toBeTruthy()
  })

  it("offers the change again once Claude's answer changes", async () => {
    render(<ForecastReview />)
    await start()
    await screen.findByText('Count sunshine: Dec 14 dried by noon.')
    await userEvent.click(
      screen.getByRole('button', { name: ReviewWords.MAKE }),
    )
    await screen.findByRole('link', { name: ReviewWords.SEE })
    await userEvent.type(screen.getByLabelText(ReviewWords.REPLY), 'And wind?')
    await userEvent.click(
      screen.getByRole('button', { name: ReviewWords.SEND }),
    )
    await screen.findByText('Wind helps too.')
    expect(screen.queryByRole('link', { name: ReviewWords.SEE })).toBeNull()
    expect(screen.getByRole('button', { name: ReviewWords.MAKE })).toBeTruthy()
  })
})
