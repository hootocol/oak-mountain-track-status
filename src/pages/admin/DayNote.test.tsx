// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DAY_NOTE_PATH, ReviewProblem } from '../../../shared/forecastReview'
import { messageOf } from '../../api'
import { DayNote } from './DayNote'
import type { AdminTools } from './tools'
import { ReviewWords } from './reviewWords'

const TODAY = '2026-12-14'
let kept: string | null
let sent: unknown[]
let refuse: string | null
let down: boolean
let serverDay: string
let gets: number

beforeEach(() => {
  kept = null
  sent = []
  refuse = null
  down = false
  serverDay = TODAY
  gets = 0
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    expect(path).toBe(DAY_NOTE_PATH)
    if (down) return Response.json({ error: 'Down' }, { status: 500 })
    if (init.method === 'POST') {
      const body = JSON.parse(String(init.body))
      sent.push(body)
      if (refuse) return Response.json({ error: refuse }, { status: 400 })
      kept = body.note.trim() || null
      return Response.json({ date: body.date, note: kept })
    }
    gets += 1
    return Response.json({ date: serverDay, note: kept })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** The note, with the page's message line, as the Today tab has it. */
function Today({ today = TODAY }: { today?: string }) {
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)
  const change: AdminTools['change'] = async (work) => {
    setBusy(true)
    try {
      setSaid((await work()).text)
      return true
    } catch (error) {
      setSaid(messageOf(error))
      return false
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p role="status">{said}</p>
      <DayNote tools={{ today, busy, change }} />
    </>
  )
}

const field = () =>
  screen.getByLabelText(ReviewWords.NOTE_LABEL) as HTMLTextAreaElement

/** The Today tab's note, once today's note is loaded. */
const open = async () => {
  render(<Today />)
  await vi.waitFor(() => expect(field().readOnly).toBe(false))
}

describe("today's note for the forecast (user, 2026-12-14)", () => {
  it("saves what the operator says about today's track", async () => {
    await open()
    await userEvent.type(field(), "Rain enough to close, but the sun's out.")
    await userEvent.click(
      screen.getByRole('button', { name: ReviewWords.SAVE }),
    )
    expect(await screen.findByText(ReviewWords.SAVED)).toBeTruthy()
    expect(sent).toEqual([
      { date: TODAY, note: "Rain enough to close, but the sun's out." },
    ])
  })

  it("shows today's note when there is one, and saves nothing unchanged", async () => {
    kept = 'Puddles in turn 2.'
    await open()
    expect(await screen.findByDisplayValue('Puddles in turn 2.')).toBeTruthy()
    expect(
      (
        screen.getByRole('button', {
          name: ReviewWords.SAVE,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
  })

  it('takes the note away when emptied', async () => {
    kept = 'Wet'
    await open()
    await screen.findByDisplayValue('Wet')
    await userEvent.clear(field())
    await userEvent.click(
      screen.getByRole('button', { name: ReviewWords.SAVE }),
    )
    expect(await screen.findByText(ReviewWords.CLEARED)).toBeTruthy()
    expect(sent).toEqual([{ date: TODAY, note: '' }])
  })

  it("says why a note wasn't saved", async () => {
    refuse = ReviewProblem.NOTE_TOO_LONG
    await open()
    await userEvent.type(field(), 'Long')
    await userEvent.click(
      screen.getByRole('button', { name: ReviewWords.SAVE }),
    )
    expect(await screen.findByText(ReviewProblem.NOTE_TOO_LONG)).toBeTruthy()
  })

  it("can't save over a note it couldn't load", async () => {
    down = true
    render(<Today />)
    expect(await screen.findByText(ReviewWords.NOTE_FAILED)).toBeTruthy()
    await userEvent.type(field(), 'Dry')
    expect((field() as HTMLTextAreaElement).value).toBe('')
    expect(
      (
        screen.getByRole('button', {
          name: ReviewWords.SAVE,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
  })

  it('keeps words typed just before midnight, for the day they are about', async () => {
    const { rerender } = render(<Today />)
    await vi.waitFor(() => expect(field().readOnly).toBe(false))
    await userEvent.type(field(), 'Dried by noon')
    serverDay = '2026-12-15'
    rerender(<Today today="2026-12-15" />)
    await vi.waitFor(() => expect(gets).toBe(2))
    expect(field().value).toBe('Dried by noon')
    await userEvent.click(
      screen.getByRole('button', { name: ReviewWords.SAVE }),
    )
    expect(await screen.findByText(ReviewWords.SAVED)).toBeTruthy()
    expect(sent).toEqual([{ date: TODAY, note: 'Dried by noon' }])
  })
})
