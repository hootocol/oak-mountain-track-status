// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MOTO_MET_KEY } from '../ask'
import { fakeSite } from '../test/fakeApi'
import { fakePush } from '../test/fakePush'
import { AlertsBell } from './AlertsBell'
import { AlertsWords } from './alertsWords'
import { AskMoto } from './AskMoto'
import { AskWords } from './askWords'
import {
  ALERTS_FIRST_MS,
  ALERTS_SHOW_MS,
  BUBBLE_EVERY_MS,
  HI_FIRST_MS,
  HI_SHOW_MS,
} from './bubbles'

afterEach(() => {
  localStorage.clear()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'

const hi = () => screen.queryByText(AskWords.HI)
const getAlerts = () => screen.queryByText(AlertsWords.HI)
/** Time passing, with what the page was waiting for answered meanwhile. */
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const met = () => localStorage.setItem(MOTO_MET_KEY, '1')

/** The header's two buttons, for a rider whose alerts are off. */
async function header({
  meet = true,
  ...push
}: { meet?: boolean } & Parameters<typeof fakePush>[0] = {}) {
  vi.useFakeTimers()
  if (meet) met()
  fakeSite()
  fakePush(push)
  render(
    <>
      <AskMoto />
      <AlertsBell />
    </>,
  )
  // The bell finds out whether alerts are on.
  await wait(0)
}

describe('the alerts bubble', () => {
  it('invites a rider to get alerts, a while after Moto says hi, and for longer', async () => {
    await header()
    await wait(ALERTS_FIRST_MS - 1)
    expect(getAlerts()).toBeNull()
    await wait(1)
    expect(getAlerts()).toBeInTheDocument()
    // A few seconds longer than Moto's hi (user, 2026-12-13).
    expect(ALERTS_SHOW_MS - HI_SHOW_MS).toBeGreaterThanOrEqual(3_000)
    await wait(ALERTS_SHOW_MS - 1)
    expect(getAlerts()).toBeInTheDocument()
    await wait(1)
    expect(getAlerts()).toBeNull()
    await wait(BUBBLE_EVERY_MS - ALERTS_SHOW_MS)
    expect(getAlerts()).toBeInTheDocument()
  })

  it('invites an iPhone rider too, who adds the site to the Home Screen first', async () => {
    await header({ supported: false, userAgent: IPHONE })
    await wait(ALERTS_FIRST_MS)
    expect(getAlerts()).toBeInTheDocument()
  })

  it('says nothing to a rider already getting alerts', async () => {
    vi.useFakeTimers()
    met()
    fakeSite()
    fakePush()
    render(<AlertsBell />)
    await wait(0)
    await act(async () =>
      screen.getByRole('button', { name: /^Alerts/ }).click(),
    )
    await act(async () =>
      screen.getByRole('button', { name: 'Turn on alerts' }).click(),
    )
    await wait(0)
    await act(async () => screen.getByRole('button', { name: 'Close' }).click())
    await wait(ALERTS_FIRST_MS + BUBBLE_EVERY_MS)
    expect(screen.getByRole('button', { name: 'Alerts, on' })).toBeVisible()
    for (let at = 0; at < BUBBLE_EVERY_MS; at += 1000) {
      await wait(1000)
      expect(getAlerts()).toBeNull()
    }
  })

  it("says nothing where a browser can't show alerts", async () => {
    await header({ supported: false })
    await wait(ALERTS_FIRST_MS)
    expect(getAlerts()).toBeNull()
  })

  it("says nothing while the bell's pane is open", async () => {
    await header()
    await act(async () =>
      screen.getByRole('button', { name: /^Alerts/ }).click(),
    )
    await wait(ALERTS_FIRST_MS)
    expect(getAlerts()).toBeNull()
  })

  // The volunteer page asks for the app in its own step (user, 2027-01-01).
  it('says nothing where told to keep quiet', async () => {
    vi.useFakeTimers()
    met()
    fakeSite()
    fakePush()
    render(<AlertsBell quiet />)
    await wait(0)
    await wait(ALERTS_FIRST_MS + BUBBLE_EVERY_MS)
    expect(getAlerts()).toBeNull()
  })

  it('opens the alerts pane when tapped; screen readers have the bell', async () => {
    await header()
    await wait(ALERTS_FIRST_MS)
    expect(getAlerts()!.closest('[aria-hidden="true"]')).not.toBeNull()
    await act(async () => getAlerts()!.click())
    expect(
      screen.getByRole('dialog', { name: AlertsWords.HEADING }),
    ).toBeInTheDocument()
    expect(getAlerts()).toBeNull()
  })
})

describe('taking turns', () => {
  it('never shows two bubbles at once', async () => {
    await header()
    let sawHi = false
    let sawAlerts = false
    for (let at = 0; at < 2 * BUBBLE_EVERY_MS; at += 500) {
      await wait(500)
      expect(hi() !== null && getAlerts() !== null).toBe(false)
      sawHi ||= hi() !== null
      sawAlerts ||= getAlerts() !== null
    }
    expect(sawHi && sawAlerts).toBe(true)
  })

  it('shows only one when their turns fall at the same moment', async () => {
    await header()
    // Moto's pane open through the bell's first turn, closed just then: Moto's
    // next hi comes round exactly when the bell's next turn does.
    await act(async () =>
      screen.getByRole('button', { name: AskWords.BUTTON }).click(),
    )
    await wait(ALERTS_FIRST_MS)
    await act(async () => screen.getByRole('button', { name: 'Close' }).click())
    let saw = 0
    for (let at = 0; at < BUBBLE_EVERY_MS + 2000; at += 500) {
      await wait(500)
      expect(hi() !== null && getAlerts() !== null).toBe(false)
      if (hi() !== null || getAlerts() !== null) saw++
    }
    expect(saw).toBeGreaterThan(0)
  })

  it('puts a bubble away when a pane opens while it shows', async () => {
    await header()
    await wait(HI_FIRST_MS)
    expect(hi()).toBeInTheDocument()
    await act(async () =>
      screen.getByRole('button', { name: /^Alerts/ }).click(),
    )
    expect(hi()).toBeNull()
    await act(async () => screen.getByRole('button', { name: 'Close' }).click())
    await wait(ALERTS_FIRST_MS - HI_FIRST_MS)
    expect(getAlerts()).toBeInTheDocument()
    await act(async () =>
      screen.getByRole('button', { name: AskWords.BUTTON }).click(),
    )
    expect(getAlerts()).toBeNull()
  })

  it("keeps Moto quiet while the bell's pane is open", async () => {
    await header()
    await act(async () =>
      screen.getByRole('button', { name: /^Alerts/ }).click(),
    )
    for (let at = 0; at < 2 * BUBBLE_EVERY_MS; at += 1000) {
      await wait(1000)
      expect(hi()).toBeNull()
    }
  })

  it('waits for Moto to be met before inviting alerts', async () => {
    await header({ meet: false })
    expect(
      screen.getByRole('button', { name: AskWords.HELLO }),
    ).toBeInTheDocument()
    for (let at = 0; at < 2 * BUBBLE_EVERY_MS; at += 1000) {
      await wait(1000)
      expect(getAlerts()).toBeNull()
    }
  })

  it("says nothing while Moto's pane is open", async () => {
    await header()
    await act(async () =>
      screen.getByRole('button', { name: AskWords.BUTTON }).click(),
    )
    for (let at = 0; at < 2 * BUBBLE_EVERY_MS; at += 1000) {
      await wait(1000)
      expect(getAlerts()).toBeNull()
    }
  })
})

describe("Moto's lines and the alerts invitation together (user, 2026-12-13)", () => {
  it('never skips the invitation for Moto, over a long visit', async () => {
    await header()
    let invites = 0
    let showing = false
    // Each second: the invitation is up for 10, so none is missed.
    for (let at = 0; at < 6 * BUBBLE_EVERY_MS; at += 1000) {
      await wait(1000)
      const now = getAlerts() !== null
      if (now && !showing) invites++
      showing = now
    }
    expect(invites).toBe(6)
  })
})
