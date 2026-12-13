// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  FEEDBACK_ADMIN_PATH,
  FeedbackKind,
  type FeedbackLog,
} from '../../../shared/feedback'
import { FeedbackTab } from './FeedbackTab'
import { FeedbackTabWords } from './feedbackTabWords'

let log: FeedbackLog | null

beforeEach(() => {
  log = {
    total: 2,
    notes: [
      {
        sentAt: '2026-12-19T15:00Z',
        kind: FeedbackKind.IDEA,
        message: 'More race photos please',
        page: '/schedule',
      },
      {
        sentAt: '2026-12-18T18:00Z',
        kind: null,
        message: 'Love it',
        page: null,
      },
    ],
  }
  vi.stubGlobal('fetch', async (path: string) => {
    expect(path).toBe(FEEDBACK_ADMIN_PATH)
    return log === null
      ? Response.json({ error: 'nope' }, { status: 500 })
      : Response.json(log)
  })
})
afterEach(() => vi.unstubAllGlobals())

describe("the admin center's Feedback page (user, 2026-12-13)", () => {
  it('shows each note, newest first, with its kind, when and the page it came from', async () => {
    render(<FeedbackTab />)
    const notes = await screen.findAllByRole('article')
    expect(notes.map((note) => note.textContent)).toEqual([
      expect.stringContaining('More race photos please'),
      expect.stringContaining('Love it'),
    ])
    expect(notes[0].textContent).toContain('Something to add')
    expect(notes[0].textContent).toContain('from /schedule')
    expect(screen.getByText(FeedbackTabWords.COUNT(2))).toBeTruthy()
  })

  it('says only the newest are shown when there are more than it shows', async () => {
    const { unmount } = render(<FeedbackTab />)
    await screen.findAllByRole('article')
    expect(screen.queryByText(FeedbackTabWords.NEWEST)).toBeNull()
    unmount()
    log = { ...log!, total: 600 }
    render(<FeedbackTab />)
    expect(await screen.findByText(FeedbackTabWords.NEWEST)).toBeTruthy()
  })

  it('says when there is none yet', async () => {
    log = { total: 0, notes: [] }
    render(<FeedbackTab />)
    expect(await screen.findByText(FeedbackTabWords.NONE)).toBeTruthy()
  })

  it("says when it couldn't load", async () => {
    log = null
    render(<FeedbackTab />)
    expect(await screen.findByText(FeedbackTabWords.FAILED)).toBeTruthy()
  })
})
