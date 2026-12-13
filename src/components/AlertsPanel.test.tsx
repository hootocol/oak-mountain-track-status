// @vitest-environment jsdom
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AlertTopic, PushPath } from '../../shared/alerts'
import { fromBase64Url } from '../../shared/base64url'
import { PUSH_KEY, fakeSite, type FakeSite } from '../test/fakeApi'
import { FAKE_ENDPOINT, FAKE_KEYS, fakePush } from '../test/fakePush'
import { AlertsPanel } from './AlertsPanel'

afterEach(() => {
  vi.unstubAllGlobals()
})

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'

const panel = () => screen.findByRole('region', { name: 'Get alerts' })

const subscriptionCalls = (site: FakeSite) =>
  site.calls.filter((c) => c.path === PushPath.SUBSCRIPTION)

describe('getting alerts', () => {
  it('turns on alerts for the topics picked', async () => {
    const site = fakeSite()
    const push = fakePush()
    const user = userEvent.setup()
    render(<AlertsPanel />)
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
    expect(
      within(alerts).getAllByRole('checkbox', { checked: true }),
    ).toHaveLength(4)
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
          topics: [AlertTopic.TRACK, AlertTopic.RACES, AlertTopic.RACE_DAY],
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
    render(<AlertsPanel />)
    const alerts = await panel()
    for (const box of within(alerts).getAllByRole('checkbox')) {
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
    render(<AlertsPanel />)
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
    render(<AlertsPanel />)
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
    render(<AlertsPanel />)
    const alerts = await panel()
    await user.click(
      await within(alerts).findByRole('button', { name: 'Turn off alerts' }),
    )
    expect(
      await within(alerts).findByText('Alerts are off for this phone.'),
    ).toBeInTheDocument()
    expect(push.subscription).toBeNull()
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
    render(<AlertsPanel />)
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
    render(<AlertsPanel />)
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
    render(<AlertsPanel />)
    const alerts = await panel()
    expect(
      await within(alerts).findByRole('button', { name: 'Turn on alerts' }),
    ).toBeInTheDocument()
  })

  it('says what to do when the browser isn’t allowed to show them', async () => {
    const site = fakeSite()
    const push = fakePush({ answer: 'denied' })
    const user = userEvent.setup()
    render(<AlertsPanel />)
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
    render(<AlertsPanel />)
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

  it('tells iPhone riders to add the site to the Home Screen first', async () => {
    fakeSite()
    fakePush({ supported: false, userAgent: IPHONE })
    render(<AlertsPanel />)
    expect(await panel()).toHaveTextContent(
      'On an iPhone or iPad (iOS 16.4 or later), alerts work once the site is on your Home Screen: tap Share, then Add to Home Screen, and open the site from there.',
    )
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('says when a browser can’t show alerts', async () => {
    fakeSite()
    fakePush({ supported: false })
    render(<AlertsPanel />)
    expect(await panel()).toHaveTextContent("This browser can't show alerts.")
  })

  it('shows nothing until alerts are set up', async () => {
    fakeSite({ pushKey: null })
    fakePush()
    render(<AlertsPanel />)
    // Long enough for the panel to hear back and settle.
    await act(() => new Promise((done) => setTimeout(done, 100)))
    expect(screen.queryByRole('region', { name: 'Get alerts' })).toBeNull()
  })
})
