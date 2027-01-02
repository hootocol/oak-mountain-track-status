// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ALERT_TOPICS, AlertTopic, PushPath } from '../../shared/alerts'
import { SITE_APP } from '../../shared/adminApp'
import { fromBase64Url } from '../../shared/base64url'
import { PUSH_KEY, fakeSite, type FakeSite } from '../test/fakeApi'
import { FAKE_ENDPOINT, FAKE_KEYS, fakePush } from '../test/fakePush'
import { AlertsBell } from './AlertsBell'
import { AlertsWords } from './alertsWords'
import { SafariBar } from '../homeScreen'

afterEach(() => {
  vi.unstubAllGlobals()
})

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'

const IPHONE_26 = IPHONE.replace('18_2', '26_2').replace('18.2', '26.2')

const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1'

const arrowAt = (bar: SafariBar) => `.get-app__arrow--${bar}`

/** The row's pictures as shown: each one's words, and which is ringed. */
const taps = (pane: HTMLElement) =>
  [...pane.querySelectorAll('.get-app__tap')].map((tap) => ({
    words: tap.textContent,
    first: tap.classList.contains('get-app__tap--first'),
  }))

const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'

const bell = () => screen.findByRole('button', { name: /^Alerts/ })

/** Opens the alerts pane from the bell, as a rider would. */
const panel = async () => {
  await userEvent.setup().click(await bell())
  return screen.getByRole('dialog', { name: 'Get alerts' })
}

const subscriptionCalls = (site: FakeSite) =>
  site.calls.filter((c) => c.path === PushPath.SUBSCRIPTION)

describe('getting alerts', () => {
  it('turns on alerts for the topics picked', async () => {
    const site = fakeSite()
    const push = fakePush()
    const user = userEvent.setup()
    render(<AlertsBell />)
    const alerts = await panel()
    // Off, saying plainly how to turn them on; every topic to start with.
    expect(
      within(alerts).getByText('Alerts are off for this phone.'),
    ).toBeInTheDocument()
    expect(
      within(alerts).getByText(
        'Pick what you want alerts about, then tap Turn on alerts.',
      ),
    ).toBeInTheDocument()
    const practice = within(alerts).getByRole('checkbox', {
      name: 'Practice is on or off',
    })
    // Every topic but the fence alerts, which a rider ticks to get (D47).
    expect(
      within(alerts).getAllByRole('checkbox', { checked: true }),
    ).toHaveLength(ALERT_TOPICS.length - 1)
    expect(
      within(alerts).getByRole('checkbox', {
        name: "Someone's at the track while it's locked up, with the camera clip",
      }),
    ).not.toBeChecked()
    await user.click(practice)
    await user.click(
      within(alerts).getByRole('button', { name: 'Turn on alerts' }),
    )

    expect(
      await within(alerts).findByText('Alerts are on for this phone.'),
    ).toBeInTheDocument()
    expect(push.asked).toBe(1)
    expect(push.registered).toBe('/sw.js')
    expect(push.subscription?.key).toEqual(fromBase64Url(PUSH_KEY))
    expect(subscriptionCalls(site)).toEqual([
      {
        method: 'POST',
        path: PushPath.SUBSCRIPTION,
        body: {
          endpoint: FAKE_ENDPOINT,
          keys: FAKE_KEYS,
          topics: [
            AlertTopic.TRACK,
            AlertTopic.RACES,
            AlertTopic.RACE_DAY,
            AlertTopic.WHATS_NEW,
          ],
        },
      },
    ])
    expect(
      within(alerts).getByRole('button', { name: 'Turn off alerts' }),
    ).toBeInTheDocument()
  })

  it('needs at least one topic', async () => {
    fakeSite()
    fakePush()
    const user = userEvent.setup()
    render(<AlertsBell />)
    const alerts = await panel()
    for (const box of within(alerts).getAllByRole('checkbox', {
      checked: true,
    })) {
      await user.click(box)
    }
    expect(
      within(alerts).getByRole('button', { name: 'Turn on alerts' }),
    ).toBeDisabled()
    expect(within(alerts).getByText('Pick at least one.')).toBeInTheDocument()
  })

  it('shows and changes the topics of a phone already getting alerts', async () => {
    const site = fakeSite({
      alerts: new Map([[FAKE_ENDPOINT, [AlertTopic.TRACK]]]),
    })
    fakePush({
      permission: 'granted',
      subscription: { endpoint: FAKE_ENDPOINT, key: new Uint8Array() },
    })
    const user = userEvent.setup()
    render(<AlertsBell />)
    const alerts = await panel()
    await within(alerts).findByText('Alerts are on for this phone.')
    expect(
      within(alerts)
        .getAllByRole('checkbox', { checked: true })
        .map((box) => box.getAttribute('value')),
    ).toEqual([AlertTopic.TRACK])
    // Nothing to save until something changes.
    expect(
      within(alerts).getByText(
        'To change what you get, tick or untick, then tap Save changes.',
      ),
    ).toBeInTheDocument()
    const saveButton = () =>
      within(alerts).queryByRole('button', { name: 'Save changes' })
    expect(saveButton()).toBeNull()

    const raceDay = within(alerts).getByRole('checkbox', {
      name: 'Race day, that morning',
    })
    await user.click(raceDay)
    await user.click(raceDay)
    expect(saveButton()).toBeNull()
    await user.click(raceDay)
    await user.click(saveButton()!)
    expect(await within(alerts).findByText('Saved.')).toBeInTheDocument()
    expect(site.alerts.get(FAKE_ENDPOINT)).toEqual([
      AlertTopic.TRACK,
      AlertTopic.RACE_DAY,
    ])
    expect(saveButton()).toBeNull()
    // Saved no longer, once something changes again.
    await user.click(raceDay)
    expect(within(alerts).queryByText('Saved.')).toBeNull()
  })

  it('needs at least one topic to save, or alerts turned off', async () => {
    fakeSite({ alerts: new Map([[FAKE_ENDPOINT, [AlertTopic.TRACK]]]) })
    fakePush({
      permission: 'granted',
      subscription: { endpoint: FAKE_ENDPOINT, key: new Uint8Array() },
    })
    const user = userEvent.setup()
    render(<AlertsBell />)
    const alerts = await panel()
    await user.click(
      await within(alerts).findByRole('checkbox', {
        name: 'The track closes or opens',
      }),
    )
    expect(
      within(alerts).queryByRole('button', { name: 'Save changes' }),
    ).toBeNull()
    expect(within(alerts).getByText('Pick at least one.')).toBeInTheDocument()
    expect(
      within(alerts).getByRole('button', { name: 'Turn off alerts' }),
    ).toBeEnabled()
  })

  it('turns alerts off', async () => {
    const site = fakeSite({
      alerts: new Map([[FAKE_ENDPOINT, [AlertTopic.TRACK]]]),
    })
    const push = fakePush({
      permission: 'granted',
      subscription: { endpoint: FAKE_ENDPOINT, key: new Uint8Array() },
    })
    const user = userEvent.setup()
    render(<AlertsBell />)
    const alerts = await panel()
    await user.click(
      await within(alerts).findByRole('button', { name: 'Turn off alerts' }),
    )
    expect(
      await within(alerts).findByText('Alerts are off for this phone.'),
    ).toBeInTheDocument()
    // The site forgets the rider's topics; the phone keeps its subscription,
    // which may carry an admin's weather alerts too (D32).
    expect(push.subscription).not.toBeNull()
    expect(push.unsubscribed).toBe(0)
    expect(site.alerts.size).toBe(0)
    expect(
      within(alerts).getByRole('button', { name: 'Turn on alerts' }),
    ).toBeInTheDocument()
  })

  it('subscribes afresh when the site key has changed since', async () => {
    fakeSite()
    const push = fakePush({
      permission: 'granted',
      subscription: { endpoint: FAKE_ENDPOINT, key: new Uint8Array(65) },
    })
    const user = userEvent.setup()
    render(<AlertsBell />)
    const alerts = await panel()
    await user.click(
      await within(alerts).findByRole('button', { name: 'Turn on alerts' }),
    )
    await within(alerts).findByText('Alerts are on for this phone.')
    expect(push.unsubscribed).toBe(1)
    expect(push.subscription?.key).toEqual(fromBase64Url(PUSH_KEY))
  })

  it('keeps a subscription made with the current key', async () => {
    fakeSite()
    const push = fakePush({
      permission: 'granted',
      subscription: { endpoint: FAKE_ENDPOINT, key: fromBase64Url(PUSH_KEY) },
    })
    const user = userEvent.setup()
    render(<AlertsBell />)
    const alerts = await panel()
    await user.click(
      await within(alerts).findByRole('button', { name: 'Turn on alerts' }),
    )
    await within(alerts).findByText('Alerts are on for this phone.')
    expect(push.unsubscribed).toBe(0)
  })

  it('offers alerts again when the site has forgotten this phone', async () => {
    fakeSite()
    fakePush({
      permission: 'granted',
      subscription: { endpoint: FAKE_ENDPOINT, key: new Uint8Array() },
    })
    render(<AlertsBell />)
    const alerts = await panel()
    expect(
      await within(alerts).findByRole('button', { name: 'Turn on alerts' }),
    ).toBeInTheDocument()
  })

  it('says what to do when the browser isn’t allowed to show them', async () => {
    const site = fakeSite()
    const push = fakePush({ answer: 'denied' })
    const user = userEvent.setup()
    render(<AlertsBell />)
    const alerts = await panel()
    await user.click(
      within(alerts).getByRole('button', { name: 'Turn on alerts' }),
    )
    expect(
      await within(alerts).findByText(
        "Alerts are blocked for this site. To get them, allow notifications for this site in your browser's settings.",
      ),
    ).toBeInTheDocument()
    expect(push.subscription).toBeNull()
    expect(subscriptionCalls(site)).toEqual([])
  })

  it('asks again only when the rider turns alerts on, if they waved it away', async () => {
    fakeSite()
    const push = fakePush({ answer: 'default' })
    const user = userEvent.setup()
    render(<AlertsBell />)
    const alerts = await panel()
    expect(push.asked).toBe(0)
    await user.click(
      within(alerts).getByRole('button', { name: 'Turn on alerts' }),
    )
    expect(
      await within(alerts).findByText(
        'Tap Allow when your browser asks, to get alerts.',
      ),
    ).toBeInTheDocument()
    expect(push.asked).toBe(1)
  })

  it('tells iPhone riders in one row to get the app first, pointing at Share', async () => {
    fakeSite()
    fakePush({ supported: false, userAgent: IPHONE })
    render(<AlertsBell />)
    const pane = await panel()
    expect(pane).toHaveTextContent(AlertsWords.GET_APP)
    expect(
      within(pane).getByText(AlertsWords.rowSays[SafariBar.SHARE]),
    ).toBeInTheDocument()
    expect(
      within(pane).getByText(AlertsWords.thenOpen(SITE_APP.title)),
    ).toBeInTheDocument()
    expect(within(pane).getByText(AlertsWords.HAVE_IT)).toBeInTheDocument()
    // The pictures: Share ringed first, then Add to Home Screen.
    expect(taps(pane)).toEqual([
      { words: AlertsWords.SHARE, first: true },
      { words: AlertsWords.ADD, first: false },
    ])
    // No paragraphs of steps (user, 2027-01-01: "too long and confusing").
    expect(pane).not.toHaveTextContent(AlertsWords.INSTALL)
    expect(within(pane).queryAllByRole('listitem')).toHaveLength(0)
    // The arrow at Safari's own Share button, gone once the pane closes.
    expect(document.querySelector(arrowAt(SafariBar.SHARE))).not.toBeNull()
    fireEvent.click(within(pane).getByRole('button', { name: 'Close' }))
    expect(document.querySelector(arrowAt(SafariBar.SHARE))).toBeNull()
    // Nothing to pick or turn on until then: it couldn't work.
    expect(screen.queryByRole('checkbox')).toBeNull()
  })

  it('points at the menu button beside the address from iOS 26', async () => {
    fakeSite()
    fakePush({ userAgent: IPHONE_26 })
    render(<AlertsBell />)
    const pane = await panel()
    expect(
      within(pane).getByText(AlertsWords.rowSays[SafariBar.MENU]),
    ).toBeInTheDocument()
    // The menu button ringed first (it has no words in Safari either).
    expect(taps(pane)).toEqual([
      { words: '', first: true },
      // Then Share, then More (user, 2027-01-01: "hamburger share more add
      // to Home Screen").
      { words: AlertsWords.SHARE, first: false },
      { words: AlertsWords.MORE, first: false },
      { words: AlertsWords.ADD, first: false },
    ])
    expect(document.querySelector(arrowAt(SafariBar.MENU))).not.toBeNull()
    expect(document.querySelector(arrowAt(SafariBar.SHARE))).toBeNull()
    // Even where Safari itself seems to offer alerts: nothing to turn on.
    expect(within(pane).queryByRole('checkbox')).toBeNull()
    expect(within(pane).queryByRole('button', { name: /alerts/i })).toBeNull()
  })

  it('gives the written steps, and no arrow, where Share could be anywhere', async () => {
    fakeSite()
    fakePush({ userAgent: IPHONE_CHROME })
    render(<AlertsBell />)
    const pane = await panel()
    expect(pane).toHaveTextContent(AlertsWords.INSTALL)
    const steps = within(pane).getAllByRole('listitem')
    expect(steps.map((step) => step.textContent)).toEqual([
      ...AlertsWords.installSteps(SITE_APP.title),
    ])
    expect(document.querySelector('.get-app__arrow')).toBeNull()
    expect(within(pane).queryByRole('checkbox')).toBeNull()
  })

  it('lets iPhone riders turn alerts on once the site is opened from the Home Screen', async () => {
    fakeSite()
    fakePush({ userAgent: IPHONE, standalone: true })
    render(<AlertsBell />)
    const pane = await panel()
    expect(within(pane).queryByText(AlertsWords.INSTALL)).toBeNull()
    expect(within(pane).getAllByRole('checkbox')).toHaveLength(
      ALERT_TOPICS.length,
    )
    expect(
      within(pane).getByRole('button', { name: 'Turn on alerts' }),
    ).toBeVisible()
  })

  it('lets Android riders turn alerts on straight from the browser', async () => {
    fakeSite()
    fakePush({ userAgent: ANDROID })
    render(<AlertsBell />)
    const pane = await panel()
    expect(within(pane).queryByText(AlertsWords.INSTALL)).toBeNull()
    expect(
      within(pane).getByRole('button', { name: 'Turn on alerts' }),
    ).toBeVisible()
  })

  it('says when a browser can’t show alerts', async () => {
    fakeSite()
    fakePush({ supported: false })
    render(<AlertsBell />)
    expect(await panel()).toHaveTextContent("This browser can't show alerts.")
  })

  it('shows nothing until alerts are set up', async () => {
    fakeSite({ pushKey: null })
    fakePush()
    render(<AlertsBell />)
    // Long enough for the bell to hear back and settle.
    await act(() => new Promise((done) => setTimeout(done, 100)))
    expect(screen.queryByRole('button', { name: /^Alerts/ })).toBeNull()
  })

  it('opens from the bell, and closes back to it', async () => {
    fakeSite()
    fakePush()
    const user = userEvent.setup()
    render(<AlertsBell />)
    const button = await bell()
    expect(button).toHaveAttribute('aria-expanded', 'false')
    await user.click(button)
    const pane = screen.getByRole('dialog', { name: 'Get alerts' })
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(
      within(pane).getByRole('button', { name: 'Turn on alerts' }),
    ).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(button).toHaveFocus()
  })

  it('gives focus back to the bell even where a tap doesn’t focus it', async () => {
    fakeSite()
    fakePush()
    render(<AlertsBell />)
    const button = await bell()
    // Safari doesn't focus a button it taps.
    fireEvent.click(button)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(button).toHaveFocus()
  })

  it('looks again when the site comes back into view', async () => {
    const site = fakeSite()
    // A blip as the site opens: no bell yet.
    site.failNext.set(PushPath.KEY, 'Down for a moment.')
    fakePush()
    render(<AlertsBell />)
    await act(() => new Promise((done) => setTimeout(done, 100)))
    expect(screen.queryByRole('button', { name: /^Alerts/ })).toBeNull()
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(await bell()).toBeInTheDocument()
  })

  it('shows topics changed elsewhere once the site is back in view', async () => {
    const site = fakeSite({
      alerts: new Map([[FAKE_ENDPOINT, [AlertTopic.TRACK]]]),
    })
    fakePush({
      permission: 'granted',
      subscription: { endpoint: FAKE_ENDPOINT, key: new Uint8Array() },
    })
    render(<AlertsBell />)
    const pane = await panel()
    await within(pane).findByText('Alerts are on for this phone.')
    const ticked = () =>
      within(pane)
        .getAllByRole('checkbox', { checked: true })
        .map((box) => box.getAttribute('value'))
    expect(ticked()).toEqual([AlertTopic.TRACK])
    site.alerts.set(FAKE_ENDPOINT, [AlertTopic.TRACK, AlertTopic.PRACTICE])
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await vi.waitFor(() =>
      expect(ticked()).toEqual([AlertTopic.TRACK, AlertTopic.PRACTICE]),
    )
  })

  it('doesn’t keep an old message for the next time it opens', async () => {
    const site = fakeSite()
    fakePush()
    const user = userEvent.setup()
    render(<AlertsBell />)
    site.failNext.set(PushPath.SUBSCRIPTION, 'Down for a moment.')
    let pane = await panel()
    await user.click(
      within(pane).getByRole('button', { name: 'Turn on alerts' }),
    )
    expect(
      await within(pane).findByText('Down for a moment.'),
    ).toBeInTheDocument()
    await user.keyboard('{Escape}')
    pane = await panel()
    expect(within(pane).queryByText('Down for a moment.')).toBeNull()
  })

  it('stays busy while closed and opened again mid-way', async () => {
    const site = fakeSite()
    fakePush()
    let release = () => {}
    site.holdSubscription = new Promise((done) => (release = done))
    const user = userEvent.setup()
    render(<AlertsBell />)
    let pane = await panel()
    await user.click(
      within(pane).getByRole('button', { name: 'Turn on alerts' }),
    )
    await user.keyboard('{Escape}')
    pane = await panel()
    expect(
      within(pane).getByRole('button', { name: 'Turn on alerts' }),
    ).toBeDisabled()
    await act(async () => release())
    expect(
      await within(pane).findByText('Alerts are on for this phone.'),
    ).toBeInTheDocument()
    expect(subscriptionCalls(site)).toHaveLength(1)
  })

  it('shows on the bell whether alerts are on for this phone', async () => {
    fakeSite()
    fakePush()
    const user = userEvent.setup()
    render(<AlertsBell />)
    expect(await bell()).toHaveAccessibleName('Alerts')
    const pane = await panel()
    await user.click(
      within(pane).getByRole('button', { name: 'Turn on alerts' }),
    )
    await within(pane).findByText('Alerts are on for this phone.')
    expect(await bell()).toHaveAccessibleName('Alerts, on')
  })
})

describe('calling riders to get alerts (user, 2026-12-13)', () => {
  const calling = async () => (await bell()).classList.contains('bell--calling')

  it('pulses the bell for a rider who could turn alerts on', async () => {
    fakeSite()
    fakePush({ userAgent: ANDROID })
    render(<AlertsBell />)
    expect(await calling()).toBe(true)
  })

  it('pulses for an iPhone rider, who adds the site to the Home Screen first', async () => {
    fakeSite()
    fakePush({ userAgent: IPHONE })
    render(<AlertsBell />)
    expect(await calling()).toBe(true)
  })

  it('stops once alerts are on', async () => {
    fakeSite({ alerts: new Map([[FAKE_ENDPOINT, [AlertTopic.TRACK]]]) })
    fakePush({
      permission: 'granted',
      subscription: { endpoint: FAKE_ENDPOINT, key: new Uint8Array() },
    })
    render(<AlertsBell />)
    expect(
      await screen.findByRole('button', { name: AlertsWords.BELL_ON }),
    ).not.toHaveClass('bell--calling')
  })

  it("doesn't call for what can't be done", async () => {
    fakeSite()
    fakePush({ supported: false })
    render(<AlertsBell />)
    expect(await calling()).toBe(false)
  })
})
