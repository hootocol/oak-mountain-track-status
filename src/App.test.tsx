// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RELEASES, WHATS_NEW_URL } from '../shared/releases'
import { TrackStatus } from '../shared/track'
import { formatTrackDate } from '../shared/trackTime'
import { App } from './App'
import { RELEASE_SEEN_KEY, WhatsNewWords } from './components/whatsNewWords'
import { TappedAlertWords } from './components/tappedAlertWords'
import { TrackPhotosWords } from './components/trackPhotosWords'
import { CLINIC_DATES, Path, navigate } from './navigation'
import { ScheduleWords } from './pages/scheduleWords'
import { MOTO_MET_KEY } from './ask'
import { AskWords } from './components/askWords'
import { FeedbackWords } from './components/feedbackWords'
import { AlertsWords } from './components/alertsWords'
import { ALERTS_FIRST_MS } from './components/bubbles'
import { VolunteerWords } from './pages/volunteerWords'
import { fakeSite } from './test/fakeApi'
import { fakePush } from './test/fakePush'
import { useAppUpdate } from './appUpdate'

// Its own tests cover how; here, only that every page does it.
vi.mock('./appUpdate', () => ({ useAppUpdate: vi.fn() }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  history.pushState({}, '', Path.HOME)
})

describe('a new version (user, 2026-12-14)', () => {
  it('comes in on every page without closing the app', () => {
    fakeSite()
    fakePush()
    render(<App />)
    expect(useAppUpdate).toHaveBeenCalled()
  })
})

describe('Santa on Christmas Eve (user, 2026-12-14)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('flies across the top of the front page, over the header', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // 6 pm at the track.
    vi.setSystemTime(new Date('2026-12-25T00:00:00Z'))
    fakeSite()
    fakePush()
    const { container } = render(<App />)
    await vi.waitFor(() =>
      expect(
        container.querySelector('.holiday-sky [data-part="santa"]'),
      ).not.toBeNull(),
    )
  })

  it('flies from noon over the ordinary daytime header, before the night sky (user, 2026-12-23)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    // Noon at the track.
    vi.setSystemTime(new Date('2026-12-24T18:00:00Z'))
    fakeSite()
    fakePush()
    const { container } = render(<App />)
    await vi.waitFor(() =>
      expect(
        container.querySelector('.holiday-sky [data-part="santa"]'),
      ).not.toBeNull(),
    )
    expect(container.querySelector('.holiday')).toBeNull()
  })
})

describe('swiping between pages (user, 2026-12-14)', () => {
  it('moves to the page before on a swipe right', async () => {
    fakeSite()
    fakePush()
    history.pushState({}, '', Path.SCHEDULE)
    render(<App />)
    const main = screen.getByRole('main')
    const page = main.querySelector('.swipe')!
    fireEvent.touchStart(page, { touches: [{ clientX: 100, clientY: 300 }] })
    fireEvent.touchMove(page, { touches: [{ clientX: 250, clientY: 290 }] })
    fireEvent.touchEnd(page, {
      changedTouches: [{ clientX: 250, clientY: 290 }],
    })
    await vi.waitFor(() => expect(window.location.pathname).toBe(Path.HOME))
    expect(
      await screen.findByRole('region', { name: /track status/i }),
    ).toBeInTheDocument()
  })
})

describe('the clinic dates (user, 2026-12-16)', () => {
  it('shows every race again when the schedule is reached by its tab', async () => {
    fakeSite()
    fakePush()
    history.pushState({}, '', CLINIC_DATES)
    render(<App />)
    const only = screen.getByRole('button', { name: ScheduleWords.CLINICS })
    expect(only).toHaveAttribute('aria-pressed', 'true')
    const tabs = screen.getByRole('navigation', { name: 'Site' })
    await userEvent.click(
      within(tabs).getByRole('link', { name: 'Race schedule' }),
    )
    expect(
      screen.getByRole('button', { name: ScheduleWords.CLINICS }),
    ).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('rider points (D44)', () => {
  it('opens a rider Moto links to, even from Rider points itself', async () => {
    fakeSite({
      riders: [
        {
          name: 'Braden Beebe',
          from: null,
          rankings: [
            {
              kind: 'nag',
              area: '',
              group: '10 Boys',
              riderClass: null,
              place: 5,
              points: 1450,
            },
          ],
        },
      ],
    })
    fakePush()
    history.pushState({}, '', Path.RIDERS)
    render(<App />)
    act(() => navigate(`${Path.RIDERS}?name=beebe`))
    expect(
      await screen.findByRole('article', { name: 'Braden Beebe' }),
    ).toBeInTheDocument()
  })
})

describe('the site header', () => {
  it('has the alerts bell, and the page no longer has its own section', async () => {
    fakeSite()
    fakePush()
    render(<App />)
    // The front page is there: its own alerts section would have been too.
    expect(
      await screen.findByRole('region', { name: /track status/i }),
    ).toBeInTheDocument()
    const header = screen.getByRole('banner')
    expect(
      await within(header).findByRole('button', { name: 'Alerts' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Get alerts' })).toBeNull()
  })

  it('has Send feedback at the top, as an icon, on every page (user, 2026-12-13, 2026-12-18)', async () => {
    fakeSite()
    fakePush()
    history.pushState({}, '', Path.SCHEDULE)
    render(<App />)
    const header = screen.getByRole('banner')
    const button = within(header).getByRole('button', {
      name: FeedbackWords.BUTTON,
    })
    // Just the icon, making room for the camera (user, 2026-12-18).
    expect(button.textContent).toBe('')
    await userEvent.click(button)
    expect(
      screen.getByRole('dialog', { name: FeedbackWords.HEADING }),
    ).toBeVisible()
  })

  it('has a feedback link in the footer, in words (user, 2026-12-18)', async () => {
    fakeSite()
    fakePush()
    render(<App />)
    const footer = screen.getByRole('contentinfo')
    await userEvent.click(
      within(footer).getByRole('button', { name: FeedbackWords.FOOTER }),
    )
    expect(
      screen.getByRole('dialog', { name: FeedbackWords.HEADING }),
    ).toBeVisible()
  })

  // COPPA's notice for what the site keeps (user, 2026-12-22).
  it('has a Privacy link in the footer that opens the privacy page', async () => {
    fakeSite()
    fakePush()
    render(<App />)
    const footer = screen.getByRole('contentinfo')
    await userEvent.click(within(footer).getByRole('link', { name: 'Privacy' }))
    expect(window.location.pathname).toBe(Path.PRIVACY)
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Privacy' }),
    ).toBeVisible()
  })

  it('has the track photos camera in the header, on every page, when there are photos (user, 2026-12-18)', async () => {
    fakeSite({
      trackPhotos: [
        { id: 12, name: 'First half', takenAt: new Date().toISOString() },
      ],
    })
    fakePush()
    history.pushState({}, '', Path.SCHEDULE)
    render(<App />)
    const header = screen.getByRole('banner')
    const camera = await within(header).findByRole('button', {
      name: TrackPhotosWords.SEE,
    })
    expect(camera.textContent).toBe('')
    // Only there: the big button under the status is gone.
    expect(
      screen.getAllByRole('button', { name: TrackPhotosWords.SEE }),
    ).toHaveLength(1)
  })
})

describe('asking Moto', () => {
  afterEach(() => {
    vi.useRealTimers()
    localStorage.clear()
  })

  it('floats in the corner, apart from the header, and opens a question pane on any page (user, 2026-12-13)', async () => {
    fakeSite()
    fakePush()
    history.pushState({}, '', Path.SCHEDULE)
    render(<App />)
    const header = screen.getByRole('banner')
    expect(
      within(header).queryByRole('button', { name: AskWords.BUTTON }),
    ).toBeNull()
    const moto = screen.getByRole('button', { name: AskWords.BUTTON })
    expect(moto).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(moto)
    const pane = screen.getByRole('dialog', { name: AskWords.HEADING })
    expect(
      within(pane).getByRole('textbox', { name: AskWords.LABEL }),
    ).toBeInTheDocument()
    await userEvent.click(within(pane).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByRole('button', { name: AskWords.BUTTON })).toHaveFocus()
  })

  // Its bubbles covered the sign-up (user, 2027-01-01: "Moto probably
  // doesn't even need to show up on this particular screen").
  it('stays off the volunteer page, and the bell keeps quiet there', async () => {
    vi.useFakeTimers()
    localStorage.setItem(MOTO_MET_KEY, '1')
    fakeSite()
    fakePush()
    history.pushState({}, '', Path.VOLUNTEER)
    render(<App />)
    // The bell finds out whether alerts are on, then waits its turn.
    await act(() => vi.advanceTimersByTimeAsync(0))
    await act(() => vi.advanceTimersByTimeAsync(ALERTS_FIRST_MS))
    expect(
      screen.getByRole('heading', { name: VolunteerWords.TITLE }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: AskWords.BUTTON })).toBeNull()
    expect(screen.queryByText(AlertsWords.HI)).toBeNull()
  })

  // What shows the bell's quiet on the volunteer page is its own doing:
  // with the same phone, it invites on any other page.
  it('lets the bell invite on the other pages', async () => {
    vi.useFakeTimers()
    localStorage.setItem(MOTO_MET_KEY, '1')
    fakeSite()
    fakePush()
    history.pushState({}, '', Path.SCHEDULE)
    render(<App />)
    // The bell finds out whether alerts are on, then waits its turn.
    await act(() => vi.advanceTimersByTimeAsync(0))
    await act(() => vi.advanceTimersByTimeAsync(ALERTS_FIRST_MS))
    expect(screen.getByText(AlertsWords.HI)).toBeInTheDocument()
  })

  it('is the only place to ask: the front page has no box of its own', async () => {
    fakeSite()
    fakePush()
    render(<App />)
    await screen.findByRole('region', { name: /track status/i })
    expect(screen.queryByRole('textbox', { name: AskWords.LABEL })).toBeNull()
  })
})

/** The notice is one button: what it says, then "See what's new". */
const SEE_BUTTON = `${WhatsNewWords.NOTICE} ${WhatsNewWords.SEE}`

describe("what's new (user, 2026-12-13)", () => {
  const [newest, older] = RELEASES
  const notice = () =>
    screen.queryByRole('region', { name: WhatsNewWords.NOTICE_LABEL })
  const start = () => {
    fakeSite()
    fakePush()
    render(<App />)
  }

  // Riders who've met Moto, so its hello isn't over the notice.
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem(MOTO_MET_KEY, '1')
  })

  it("waits until the rider has met Moto, so Moto's hello isn't over it", async () => {
    localStorage.removeItem(MOTO_MET_KEY)
    start()
    await screen.findByRole('region', { name: /track status/i })
    expect(notice()).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: AskWords.BUTTON }))
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(await screen.findByText(WhatsNewWords.NOTICE)).toBeVisible()
  })

  it("never shows on a phone that can't remember it was seen", async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    start()
    await screen.findByRole('region', { name: /track status/i })
    expect(notice()).toBeNull()
  })

  it('goes back to the top of the page, not the footer, once read', async () => {
    start()
    await userEvent.click(
      await screen.findByRole('button', { name: SEE_BUTTON }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    const footer = screen.getByRole('contentinfo')
    expect(footer.contains(document.activeElement)).toBe(false)
    expect(screen.getByRole('main').contains(document.activeElement)).toBe(true)
  })

  it('says lightly that something is new, once per release', async () => {
    start()
    expect(await screen.findByText(WhatsNewWords.NOTICE)).toBeVisible()
    // A pulsing icon draws the eye to it, without a banner (user, 2026-12-13).
    expect(notice()!.querySelector('.whats-new__icon svg')).not.toBeNull()
    await userEvent.click(
      within(notice()!).getByRole('button', { name: WhatsNewWords.DISMISS }),
    )
    expect(notice()).toBeNull()
    cleanup()
    start()
    // Seen on this phone: not again until the next release.
    await screen.findByRole('region', { name: /track status/i })
    expect(notice()).toBeNull()
    cleanup()
    localStorage.setItem(RELEASE_SEEN_KEY, older.version)
    start()
    expect(await screen.findByText(WhatsNewWords.NOTICE)).toBeVisible()
  })

  it('shows what changed, newest first, with earlier releases to scroll through', async () => {
    start()
    await userEvent.click(
      await screen.findByRole('button', { name: SEE_BUTTON }),
    )
    const pane = screen.getByRole('dialog', { name: WhatsNewWords.HEADING })
    // The notice stays put while the notes are open, so the page doesn't
    // shift under them as they open: it caught the scrolling on an iPhone
    // (user, 2026-12-15). It's seen already, though.
    expect(document.querySelector('.whats-new')).not.toBeNull()
    expect(localStorage.getItem(RELEASE_SEEN_KEY)).toBe(newest.version)
    // A handle to drag the notes down and away by (user, 2026-12-15).
    expect(pane.querySelector('.sheet__handle')).not.toBeNull()
    const releases = within(pane).getAllByRole('article')
    expect(releases).toHaveLength(RELEASES.length)
    expect(
      within(releases[0]).getByRole('heading', { level: 3 }),
    ).toHaveTextContent(newest.title)
    expect(releases[0]).toHaveTextContent(`Version ${newest.version}`)
    // When it was released, plainly.
    expect(within(releases[0]).getByText(/^Released /)).toHaveTextContent(
      `Released ${formatTrackDate(newest.date)}, ${newest.date.slice(0, 4)}`,
    )
    expect(
      within(releases.at(-1)!).getByText(
        'Released Saturday, December 12, 2026',
      ),
    ).toBeVisible()
    const firstChange = (newest.newThings ??
      newest.improved ??
      newest.fixed)![0]
    expect(releases[0]).toHaveTextContent(firstChange.what)
    expect(releases.at(-1)).toHaveTextContent('Version 1.0.0')
    // Opening it counts as seen.
    await userEvent.click(within(pane).getByRole('button', { name: 'Close' }))
    expect(notice()).toBeNull()
  })

  it("shows a tapped release alert whole, then what's new from its link (user, 2026-12-18)", async () => {
    localStorage.setItem(RELEASE_SEEN_KEY, newest.version)
    vi.stubGlobal('caches', {
      open: async () => ({
        match: async () =>
          new Response(
            JSON.stringify({ title: 'Something new', body: 'All of it.' }),
          ),
      }),
    })
    history.pushState({}, '', `${WHATS_NEW_URL}#alert=k1`)
    start()
    const alert = await screen.findByRole('dialog', {
      name: TappedAlertWords.FEATURE,
    })
    expect(alert).toHaveTextContent('All of it.')
    expect(
      screen.queryByRole('dialog', { name: WhatsNewWords.HEADING }),
    ).not.toBeInTheDocument()
    await userEvent.click(
      within(alert).getByRole('link', { name: TappedAlertWords.WHATS_NEW }),
    )
    expect(
      await screen.findByRole('dialog', { name: WhatsNewWords.HEADING }),
    ).toBeVisible()
    expect(
      screen.queryByRole('dialog', { name: TappedAlertWords.FEATURE }),
    ).not.toBeInTheDocument()
    expect(location.pathname).toBe(Path.HOME)
  })

  it('shows the release notes at once when a release alert opens the site (user, 2026-12-17)', () => {
    localStorage.setItem(RELEASE_SEEN_KEY, newest.version)
    history.pushState({}, '', WHATS_NEW_URL)
    start()
    expect(
      screen.getByRole('dialog', { name: WhatsNewWords.HEADING }),
    ).toBeVisible()
    // Out of the address, so sharing or reloading the page doesn't open them.
    expect(location.search).toBe('')
    expect(location.pathname).toBe(Path.HOME)
  })

  it('can always be opened from the footer', async () => {
    localStorage.setItem(RELEASE_SEEN_KEY, newest.version)
    start()
    const footer = screen.getByRole('contentinfo')
    await userEvent.click(
      within(footer).getByRole('button', { name: WhatsNewWords.FOOTER }),
    )
    expect(
      screen.getByRole('dialog', { name: WhatsNewWords.HEADING }),
    ).toBeVisible()
  })

  it('shows the version at the very bottom of the footer, on its own (user, 2026-12-14)', () => {
    localStorage.setItem(RELEASE_SEEN_KEY, newest.version)
    start()
    const footer = screen.getByRole('contentinfo')
    const plate = within(footer).getByText(`v${newest.version}`)
    expect(plate).toHaveAccessibleName(`Version ${newest.version}`)
    expect(footer.lastElementChild).toContainElement(plate)
    // Not tucked into another line of the footer.
    expect(footer.lastElementChild?.textContent).toBe(`v${newest.version}`)
  })

  it('says how to try each new thing (user, 2026-12-13)', async () => {
    start()
    await userEvent.click(
      await screen.findByRole('button', { name: SEE_BUTTON }),
    )
    const pane = screen.getByRole('dialog', { name: WhatsNewWords.HEADING })
    // The newest release with something new in it.
    const at = RELEASES.findIndex((r) => r.newThings)
    const first = within(pane).getAllByRole('article')[at]
    const change = RELEASES[at].newThings![0]
    const item = within(first).getByText(change.what).closest('li')!
    expect(item).toHaveTextContent(`${WhatsNewWords.TRY} ${change.how}`)
    // A change with nothing to try says nothing more.
    const plain = RELEASES.flatMap((r) => r.improved ?? []).find((c) => !c.how)!
    expect(within(pane).getByText(plain.what).closest('li')!.textContent).toBe(
      plain.what,
    )
  })

  it("names each kind of change, and leaves out kinds a release hasn't", async () => {
    start()
    await userEvent.click(
      await screen.findByRole('button', { name: SEE_BUTTON }),
    )
    const pane = screen.getByRole('dialog', { name: WhatsNewWords.HEADING })
    const shown = within(pane).getAllByRole('article')
    RELEASES.forEach((release, i) => {
      const kinds = (['newThings', 'improved', 'fixed'] as const).filter(
        (kind) => release[kind],
      )
      expect(
        within(shown[i])
          .queryAllByRole('heading', { level: 4 })
          .map((h) => h.textContent),
      ).toEqual(kinds.map((kind) => WhatsNewWords.KINDS[kind]))
    })
    // Some release leaves a kind out, so leaving out is tested.
    expect(RELEASES.some((r) => !r.fixed)).toBe(true)
  })
})

describe('a phone that loses signal (user, 2026-12-13)', () => {
  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem(MOTO_MET_KEY, '1')
  })

  it('shows the last status it saw today, and says when, rather than nothing', async () => {
    fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: new Date().toISOString() },
    })
    fakePush()
    render(<App />)
    await screen.findByRole('heading', { level: 1, name: /Open$/ })
    cleanup()

    const site = fakeSite()
    site.failNext.set('/api/track', 'offline')
    fakePush()
    render(<App />)
    expect(
      await screen.findByRole('heading', { level: 1, name: /Open$/ }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        /^Can't refresh right now\. This is from today at .+, so it may have changed\.$/,
      ),
    ).toBeVisible()
  })
})
