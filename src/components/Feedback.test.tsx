// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  FEEDBACK_PATH,
  FeedbackKind,
  FeedbackProblem,
} from '../../shared/feedback'
import { shouldAskForFeedback } from '../feedbackAsk'
import { FeedbackAsk, FeedbackButton } from './Feedback'
import { FeedbackWords } from './feedbackWords'

let sent: unknown[]
let reply: () => Response

beforeEach(() => {
  localStorage.clear()
  sent = []
  reply = () => Response.json({ sent: true })
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    expect(path).toBe(FEEDBACK_PATH)
    sent.push(JSON.parse(String(init?.body)))
    return reply()
  })
})
afterEach(() => vi.unstubAllGlobals())

const sheet = () => screen.getByRole('dialog')

describe('the feedback button (user, 2026-12-13)', () => {
  it('opens a form that sends what a rider writes, its kind and the page, then thanks them', async () => {
    const user = userEvent.setup()
    render(<FeedbackButton page="/schedule" />)
    await user.click(screen.getByRole('button', { name: FeedbackWords.BUTTON }))
    expect(within(sheet()).getByText(FeedbackWords.PRIVATE)).toBeTruthy()
    await user.click(
      within(sheet()).getByRole('button', { name: 'Something to add' }),
    )
    await user.type(
      within(sheet()).getByLabelText(FeedbackWords.LABEL),
      'More race photos',
    )
    await user.click(
      within(sheet()).getByRole('button', { name: FeedbackWords.SEND }),
    )
    expect(sent).toEqual([
      {
        message: 'More race photos',
        kind: FeedbackKind.IDEA,
        page: '/schedule',
      },
    ])
    expect(within(sheet()).getByRole('status').textContent).toBe(
      FeedbackWords.THANKS,
    )
  })

  it('sends no kind when none is picked, and a second tap unpicks one', async () => {
    const user = userEvent.setup()
    render(<FeedbackButton page="/" />)
    await user.click(screen.getByRole('button', { name: FeedbackWords.BUTTON }))
    const like = within(sheet()).getByRole('button', {
      name: 'Something I like',
    })
    await user.click(like)
    expect(like.getAttribute('aria-pressed')).toBe('true')
    await user.click(like)
    expect(like.getAttribute('aria-pressed')).toBe('false')
    await user.type(within(sheet()).getByLabelText(FeedbackWords.LABEL), 'Hi')
    await user.click(
      within(sheet()).getByRole('button', { name: FeedbackWords.SEND }),
    )
    expect(sent).toEqual([{ message: 'Hi', kind: null, page: '/' }])
  })

  it("says what's wrong, and keeps what they wrote, when it can't send", async () => {
    reply = () =>
      Response.json({ error: FeedbackProblem.VISITOR_LIMIT }, { status: 429 })
    const user = userEvent.setup()
    render(<FeedbackButton page="/" />)
    await user.click(screen.getByRole('button', { name: FeedbackWords.BUTTON }))
    await user.type(within(sheet()).getByLabelText(FeedbackWords.LABEL), 'x')
    await user.click(
      within(sheet()).getByRole('button', { name: FeedbackWords.SEND }),
    )
    expect(within(sheet()).getByRole('alert').textContent).toBe(
      FeedbackProblem.VISITOR_LIMIT,
    )
    expect(
      (
        within(sheet()).getByLabelText(
          FeedbackWords.LABEL,
        ) as HTMLTextAreaElement
      ).value,
    ).toBe('x')
  })

  it("won't send nothing", async () => {
    const user = userEvent.setup()
    render(<FeedbackButton page="/" />)
    await user.click(screen.getByRole('button', { name: FeedbackWords.BUTTON }))
    await user.click(
      within(sheet()).getByRole('button', { name: FeedbackWords.SEND }),
    )
    expect(sent).toEqual([])
    expect(within(sheet()).getByRole('alert').textContent).toBe(
      FeedbackProblem.EMPTY,
    )
  })

  it("counts as answering the site's ask, so the front page doesn't ask right after", async () => {
    vi.useFakeTimers({
      toFake: ['Date'],
      now: new Date('2026-12-18T18:00:00Z'),
    })
    const user = userEvent.setup()
    render(<FeedbackButton page="/schedule" />)
    await user.click(screen.getByRole('button', { name: FeedbackWords.BUTTON }))
    await user.type(within(sheet()).getByLabelText(FeedbackWords.LABEL), 'Hi')
    await user.click(
      within(sheet()).getByRole('button', { name: FeedbackWords.SEND }),
    )
    await screen.findByRole('status')
    expect(localStorage.getItem('feedback-asked')).toBe('2026-12-18')
    vi.useRealTimers()
  })
})

describe('asking riders for feedback (user, 2026-12-13)', () => {
  it('asks a rider back for a third day or more, then not again for 60 days once they answer or say no', () => {
    expect(shouldAskForFeedback(null, null, '2026-12-18')).toBe(false)
    expect(shouldAskForFeedback('2026-12-17', null, '2026-12-18')).toBe(false)
    expect(shouldAskForFeedback('2026-12-15', null, '2026-12-18')).toBe(true)
    expect(shouldAskForFeedback('2026-12-01', '2026-12-10', '2027-02-07')).toBe(
      false,
    )
    expect(shouldAskForFeedback('2026-12-01', '2026-12-10', '2027-02-08')).toBe(
      true,
    )
  })

  it("reads a stored day it doesn't understand as none, never breaking the page", () => {
    expect(shouldAskForFeedback('garbage', null, '2026-12-18')).toBe(false)
    expect(shouldAskForFeedback('2026-12-01', 'garbage', '2026-12-18')).toBe(
      true,
    )
    localStorage.setItem('feedback-first-seen', 'garbage')
    localStorage.setItem('feedback-asked', '{}')
    render(<FeedbackAsk today="2026-12-18" page="/" />)
    expect(screen.queryByText(FeedbackWords.ASK)).toBeNull()
    // Today becomes the first day seen, so the rider is asked in time.
    expect(localStorage.getItem('feedback-first-seen')).toBe('2026-12-18')
  })

  it("isn't shown on a first visit, and remembers that visit", () => {
    render(<FeedbackAsk today="2026-12-18" page="/" />)
    expect(screen.queryByText(FeedbackWords.ASK)).toBeNull()
    render(<FeedbackAsk today="2026-12-21" page="/" />)
    expect(screen.getByText(FeedbackWords.ASK)).toBeTruthy()
  })

  it('goes away for a while when dismissed', async () => {
    localStorage.setItem('feedback-first-seen', '2026-12-01')
    const user = userEvent.setup()
    const { unmount } = render(<FeedbackAsk today="2026-12-18" page="/" />)
    await user.click(
      screen.getByRole('button', { name: FeedbackWords.NOT_NOW }),
    )
    expect(screen.queryByText(FeedbackWords.ASK)).toBeNull()
    unmount()
    render(<FeedbackAsk today="2026-12-19" page="/" />)
    expect(screen.queryByText(FeedbackWords.ASK)).toBeNull()
  })

  it('opens the form, and once sent, stops asking', async () => {
    localStorage.setItem('feedback-first-seen', '2026-12-01')
    const user = userEvent.setup()
    render(<FeedbackAsk today="2026-12-18" page="/" />)
    await user.click(
      screen.getByRole('button', { name: FeedbackWords.TELL_US }),
    )
    await user.type(
      within(sheet()).getByLabelText(FeedbackWords.LABEL),
      'Great site',
    )
    await user.click(
      within(sheet()).getByRole('button', { name: FeedbackWords.SEND }),
    )
    expect(localStorage.getItem('feedback-asked')).toBe('2026-12-18')
    // The ask is gone once sent, and closing the sheet doesn't lose the place.
    expect(screen.queryByText(FeedbackWords.ASK)).toBeNull()
    await user.click(
      within(sheet()).getByRole('button', { name: FeedbackWords.DONE }),
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement?.isConnected).toBe(true)
  })

  it("keeps the place when it's put off with Not now", async () => {
    localStorage.setItem('feedback-first-seen', '2026-12-01')
    const user = userEvent.setup()
    render(<FeedbackAsk today="2026-12-18" page="/" />)
    await user.click(
      screen.getByRole('button', { name: FeedbackWords.NOT_NOW }),
    )
    expect(document.activeElement).not.toBe(document.body)
    expect(document.activeElement?.isConnected).toBe(true)
  })
})
