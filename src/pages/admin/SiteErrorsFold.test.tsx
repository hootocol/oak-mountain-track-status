// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  SITE_ERRORS_PATH,
  clearPath,
  type SiteError,
} from '../../../shared/siteErrors'
import { messageOf } from '../../api'
import { SiteErrorsFold } from './SiteErrorsFold'
import { SiteErrorsWords } from './siteErrorsWords'
import type { AdminTools } from './tools'

let kept: SiteError[]
let deletes: string[]
let down: boolean

const TRACK_LIST: SiteError = {
  what: "USA BMX's track list wasn't read:",
  reason: '503',
  firstAt: '2026-12-14T08:00Z',
  lastAt: '2026-12-16T08:00Z',
  times: 3,
}
const WEATHER: SiteError = {
  what: 'Weather check failed:',
  reason: 'timeout',
  firstAt: '2026-12-16T18:05Z',
  lastAt: '2026-12-16T18:05Z',
  times: 1,
}

beforeEach(() => {
  kept = []
  deletes = []
  down = false
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    if (down) return Response.json({ error: 'Down' }, { status: 500 })
    if (init.method === 'DELETE') {
      deletes.push(path)
      kept = []
    } else expect(path).toBe(SITE_ERRORS_PATH)
    return Response.json({ errors: kept })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function Page() {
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
      <SiteErrorsFold tools={{ busy, change }} />
    </>
  )
}

describe("the site's errors, folded at the top of the admin page (user, 2026-12-16)", () => {
  it('says there are none, quietly', async () => {
    render(<Page />)
    expect(await screen.findByText(SiteErrorsWords.NONE)).toBeTruthy()
    expect(document.querySelector('.site-errors--some')).toBeNull()
  })

  it('counts them in the header, and lists each when opened', async () => {
    kept = [WEATHER, TRACK_LIST]
    render(<Page />)
    const header = await screen.findByText(SiteErrorsWords.problems(2))
    expect(document.querySelector('.site-errors--some')).not.toBeNull()
    await userEvent.click(header)
    expect(screen.getByText("USA BMX's track list wasn't read:")).toBeTruthy()
    expect(screen.getByText('503')).toBeTruthy()
    expect(screen.getByText(SiteErrorsWords.times(TRACK_LIST))).toBeTruthy()
    expect(screen.getByText(SiteErrorsWords.times(WEATHER))).toBeTruthy()
  })

  it('clears the ones seen, up to the newest shown', async () => {
    kept = [WEATHER, TRACK_LIST]
    render(<Page />)
    await userEvent.click(await screen.findByText(SiteErrorsWords.problems(2)))
    await userEvent.click(
      screen.getByRole('button', { name: SiteErrorsWords.CLEAR }),
    )
    expect(await screen.findByText(SiteErrorsWords.CLEARED)).toBeTruthy()
    expect(deletes).toEqual([clearPath(WEATHER.lastAt)])
    expect(screen.getByText(SiteErrorsWords.NONE)).toBeTruthy()
  })

  it("says when they couldn't be loaded", async () => {
    down = true
    render(<Page />)
    expect(await screen.findByText(SiteErrorsWords.FAILED)).toBeTruthy()
  })
})

describe('the words for each error', () => {
  it('says how often and when', () => {
    expect(SiteErrorsWords.times(WEATHER)).toMatch(/^Once, /)
    expect(SiteErrorsWords.times(TRACK_LIST)).toMatch(
      /^3 times since .+, last /,
    )
    expect(SiteErrorsWords.problems(1)).toMatch(/^1 problem in/)
    expect(SiteErrorsWords.problems(2)).toMatch(/^2 problems in/)
  })
})
