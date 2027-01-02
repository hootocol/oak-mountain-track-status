// @vitest-environment jsdom
import {
  NEW_VOLUNTEERS_PATH,
  CREWS_PATH,
  CrewJobProblem,
  CrewProblem,
  crewJobPath,
  Job,
  RACE_LEADS_PATH,
  VOLUNTEER_LIST_PATH,
  VolunteerWarning,
  SignedUpIn,
  approvePath,
  crewLevel,
  volunteerPath,
  type LeadCrew,
  type ListedVolunteer,
  type NewVolunteer,
} from '../../shared/crew'
import { NewVolunteerWords } from './admin/newVolunteerWords'
import { StaffingWords as W } from './admin/staffingWords'
import { HomeTrack } from '../../shared/homeTrack'
import { CrewAnswer } from '../../shared/crewReminders'
import { Happened, type GradedDay } from '../../shared/forecastAccuracy'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PracticeProblem } from '../../shared/practice'
import { ClosureProblem } from '../../shared/closures'
import { ADMIN_APP } from '../adminApp'
import { RaceProblem, USUAL_RACE, RacePoints } from '../../shared/races'
import type { Race } from '../../shared/track'
import { RaceState, TrackStatus, ClinicKind } from '../../shared/track'
import { AdminPath } from '../../shared/apiPaths'
import { Method } from '../../shared/http'
import { MOTO_LIMITS_PATH, MotoLimitProblem } from '../../shared/motoUse'
import { MotoTodayWords } from './admin/motoTodayWords'
import { HERE_EVERY_MS } from '../../shared/visits'
import { Path } from '../navigation'
import {
  ChanceCause,
  OpenChance,
  type DayChance,
} from '../../shared/trackDrying'
import { addDays, trackDate } from '../../shared/trackTime'
import {
  WEATHER_CHECK_PATH,
  WeatherAnswer,
  WeatherQuestion,
} from '../../shared/weatherCheck'
import { OutlookKind, OutlookPath, PlannedForecast } from '../../shared/outlook'
import { fakeSite, type FakeSite } from '../test/fakeApi'
import { FAKE_ENDPOINT, fakePush } from '../test/fakePush'
import { api } from '../api'
import { reloadPage } from '../appUpdate'
import { AdminPage } from './AdminPage'
import { resetFence } from './admin/useFence'
import {
  DEFAULT_FENCE_SETTINGS,
  FenceReason,
  type AdminFence,
} from '../../shared/fence'
import { AdminWords } from './admin/adminWords'
import { SiteErrorsWords } from './admin/siteErrorsWords'
import { RaceListWords } from './admin/raceListWords'

vi.mock('../appUpdate', async (original) => ({
  ...(await original<typeof import('../appUpdate')>()),
  reloadPage: vi.fn(),
}))
import {
  USA_BMX_CANCEL_PATH,
  USA_BMX_RACES_PATH,
} from '../../shared/usaBmxRequests'
import { AdminAlertTopic, FENCE_CLIP_PARAM } from '../../shared/alerts'
import { fenceClipVideoPath } from '../../shared/fence'
import { FenceClipWords } from '../components/fenceClipWords'
import { ALERTS_FIRST_MS } from '../components/bubbles'
import { AlertsWords } from '../components/alertsWords'
import { openAllSections } from '../test/openSections'
import { PEOPLE_PATH, StaffRole, personPath } from '../../shared/people'
import { PeopleWords } from './admin/peopleWords'
import { LeadWords } from './admin/leadWords'
import { SLIDE_MS } from '../swipeTabs'
import { ClinicProblem, newClinic } from '../../shared/clinics'

// 8:00 am at the track on Friday, December 11, 2026.
const NOW = new Date('2026-12-11T14:00:00Z')
/** What the admin sends for a race. */
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
const SETUP = {
  practiceStart: '09:00',
  practiceEnd: '10:30',
  clinics: [],
  name: null,
  fee: null,
  points: RacePoints.SINGLE,
}
/** A new volunteer waiting to be approved (PLAN item 19). */
const JO_NEW: NewVolunteer = {
  id: 30,
  name: 'Jo Bishop',
  phone: '2055550177',
  signedUp: '2026-12-15T02:14:00Z',
  signedUpIn: null,
  races: [],
  homeTrack: null,
  zip: null,
  miles: null,
  warnings: [],
  takesOver: [],
}
/** A race that's on, as the site gives it back. */
const RACE = {
  ...SETUP,
  state: RaceState.ON,
  postponedTo: null,
  makeupFor: null,
}

let site: FakeSite

beforeEach(() => {
  resetFence()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/**
 * The admin, signed in, on one of its tabs, its sections open (or as they
 * start, folded).
 */
async function open(
  start: Partial<FakeSite> = {},
  path: string = Path.ADMIN,
  {
    folded = false,
    signedInAs = 'operator@example.com',
  }: { folded?: boolean; signedInAs?: string } = {},
) {
  if (!folded) openAllSections()
  window.history.pushState(null, '', path)
  site = fakeSite(start)
  const user = userEvent.setup()
  render(<AdminPage />)
  await screen.findByText(`Signed in as ${signedInAs}`)
  // The page shows before its effects run (the swipe's touch listeners
  // among them): let them, so a test can't act on a page not yet set up.
  await act(async () => {})
  return user
}

const openRaces = (start: Partial<FakeSite> = {}) =>
  open(start, Path.ADMIN_RACES)

const day = (name: RegExp) => screen.getByRole('button', { name })

/** On, Off or Say nothing, for today's practice. */
const practiceChoice = (name: 'On' | 'Off' | 'Say nothing') =>
  within(screen.getByRole('group', { name: 'Practice tonight?' })).getByRole(
    'button',
    { name },
  )
const sheet = () => screen.getByRole('dialog')
const inSheet = () => within(sheet())

/** Opens a race from "Coming up". */
async function openRace(
  user: ReturnType<typeof userEvent.setup>,
  name: RegExp,
) {
  const comingUp = screen.getByRole('list', { name: 'Coming up' })
  await user.click(within(comingUp).getByRole('button', { name }))
  return inSheet()
}

/**
 * The changes the page sent, and the last: reads (GETs) after them, like
 * the Races tab's check for races to make up, don't count.
 */
const changes = () => site.calls.filter((call) => call.method !== Method.GET)
const lastChange = () => changes().at(-1)

/** Moto's usual daily limits, as the site gives them. */
const USUAL_LIMITS = { visitor: 20, site: 300 }
const MOST_LIMITS = { visitor: 100, site: 1500 }

/** Says yes when asked "Are you sure?" (user, 2026-12-15). */
async function sayYes(user: ReturnType<typeof userEvent.setup>, yes: string) {
  const ask = await screen.findByRole('alertdialog')
  await user.click(within(ask).getByRole('button', { name: yes }))
}

/** Taps a track status, and says yes when asked (user, 2026-12-31). */
async function pickStatus(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  await user.click(screen.getByRole('button', { name }))
  await sayYes(user, 'Yes, change it')
  expect(screen.queryByRole('alertdialog')).toBeNull()
}

describe('the admin section', () => {
  it('reloads the page from the header (user, 2026-12-16)', async () => {
    await open()
    await userEvent.click(
      screen.getByRole('button', { name: AdminWords.RELOAD }),
    )
    expect(reloadPage).toHaveBeenCalledTimes(1)
  })

  // On Today alone, not at the top of every tab (user, 2026-12-17).
  it("shows the site's errors folded on Today (user, 2026-12-16)", async () => {
    await open()
    expect(await screen.findByText(SiteErrorsWords.NONE)).toBeInTheDocument()
  })

  // One band at the top: fence alerts, the site's problems on Today, and
  // who's signed in (user, 2026-12-20).
  const BAND_FENCE: AdminFence = {
    settings: DEFAULT_FENCE_SETTINGS,
    state: {
      isOn: false,
      reason: FenceReason.OPEN,
      status: null,
      pausedUntil: null,
      nightlyEnd: null,
    },
    pickedCameras: 1,
    signedIn: true,
    alertsHeldUntil: null,
  }

  it('gathers fence alerts, problems and who is signed in into one band on Today', async () => {
    await open({ fence: BAND_FENCE })
    const band = screen.getByRole('region', { name: AdminWords.BAND })
    expect(
      await within(band).findByRole('status', { name: 'Fence alerts' }),
    ).toHaveTextContent('Fence alerts are OFF')
    expect(
      await within(band).findByText(SiteErrorsWords.NONE),
    ).toBeInTheDocument()
    expect(
      within(band).getByText(/Signed in as operator@example.com/),
    ).toBeInTheDocument()
  })

  it('keeps the band on the other tabs, without the problems', async () => {
    await open({ fence: BAND_FENCE }, Path.ADMIN_RACES)
    const band = screen.getByRole('region', { name: AdminWords.BAND })
    expect(
      await within(band).findByRole('status', { name: 'Fence alerts' }),
    ).toBeInTheDocument()
    expect(within(band).getByText(/Signed in as/)).toBeInTheDocument()
    expect(within(band).queryByText(SiteErrorsWords.NONE)).toBeNull()
  })

  it("leaves the site's errors off the other tabs (user, 2026-12-17)", async () => {
    await open({}, Path.ADMIN_RACES)
    await screen.findByRole('heading', { name: 'Races' })
    expect(screen.queryByText(SiteErrorsWords.NONE)).not.toBeInTheDocument()
    expect(screen.queryByText(SiteErrorsWords.LOADING)).not.toBeInTheDocument()
  })

  it("shows a tapped test fence alert's clip, as riders see one (user, 2026-12-18)", async () => {
    await open({}, `${Path.ADMIN}?${FENCE_CLIP_PARAM}=7`)
    expect(await screen.findByLabelText(FenceClipWords.CLIP)).toHaveAttribute(
      'src',
      fenceClipVideoPath('7'),
    )
  })

  it('keeps the page as the admin app’s, as the Worker sends it', async () => {
    document.head.innerHTML = `<link rel="manifest" href="${ADMIN_APP.manifest}" />`
    await open()
    expect(
      document.querySelector('link[rel="manifest"]')!.getAttribute('href'),
    ).toBe(ADMIN_APP.manifest)
    document.head.innerHTML = ''
  })

  it("has its own menu instead of the site's, and its own bell", async () => {
    await open()
    const menu = screen.getByRole('navigation', { name: 'Admin' })
    expect(
      within(menu)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Today', Path.ADMIN],
      ['Races', Path.ADMIN_RACES],
      ['Posts', Path.ADMIN_POSTS],
      ['Photos', Path.ADMIN_PHOTOS],
      ['Questions', Path.ADMIN_QUESTIONS],
      ['Forecast', Path.ADMIN_FORECAST],
      ['Feedback', Path.ADMIN_FEEDBACK],
    ])
    // The bell in its place, no way off to the riders' site (user, 2026-12-15).
    expect(screen.queryByRole('link', { name: 'View site' })).toBeNull()
    expect(
      await screen.findByRole('button', { name: /^Alerts/ }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Race schedule' }),
    ).not.toBeInTheDocument()
  })

  it('opens on Today, and each tab shows only its own controls', async () => {
    const user = await open({ races: [{ date: '2026-12-19', ...RACE }] })
    const menu = screen.getByRole('navigation', { name: 'Admin' })
    expect(within(menu).getByRole('link', { name: 'Today' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByRole('button', { name: 'Open' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Coming up' })).toBeNull()

    await user.click(within(menu).getByRole('link', { name: 'Races' }))
    expect(
      await screen.findByRole('list', { name: 'Coming up' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open' })).toBeNull()

    await user.click(within(menu).getByRole('link', { name: 'Posts' }))
    expect(
      await screen.findByLabelText('Post about the track status'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Coming up' })).toBeNull()
  })
})

describe('switching tabs', () => {
  /** The browser's Back button, or any change of page outside a link. */
  const goTo = (path: string) =>
    act(() => {
      window.history.pushState(null, '', path)
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

  it('leaves an open race and its messages behind', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    await user.clear(race.getByLabelText('Starts'))
    await user.click(race.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    goTo(Path.ADMIN)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    // What goes wrong on the new tab still shows.
    await user.click(screen.getByRole('button', { name: 'Change times' }))
    const ends = within(
      screen.getByRole('group', { name: 'Practice times' }),
    ).getByLabelText('Ends')
    await user.clear(ends)
    await user.type(ends, '1600')
    await user.click(practiceChoice('On'))
    expect(screen.getByRole('alert')).toHaveTextContent(PracticeProblem.ORDER)
    goTo(Path.ADMIN_RACES)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('moves to the next tab on a swipe left (user, 2026-12-14)', async () => {
    await open()
    const main = screen.getByRole('main')
    const page = main.querySelector('.swipe')!
    // A long drag, past a third of jsdom's 1024px width (flicks are pinned
    // in swipeTabs.test.tsx). The page slides for SLIDE_MS, then moves on:
    // the clock is stepped by hand, so a busy test run can't make it late.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      fireEvent.touchStart(page, { touches: [{ clientX: 900, clientY: 300 }] })
      fireEvent.touchMove(page, { touches: [{ clientX: 400, clientY: 310 }] })
      fireEvent.touchEnd(page, {
        changedTouches: [{ clientX: 400, clientY: 310 }],
      })
      act(() => vi.advanceTimersByTime(SLIDE_MS))
    } finally {
      vi.useRealTimers()
    }
    expect(
      window.location.pathname,
      `the swipe area was ${page.isConnected ? 'on' : 'off'} the page`,
    ).toBe(Path.ADMIN_RACES)
  })

  it("doesn't carry what was done on one tab to the next", async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    await user.click(race.getByRole('button', { name: 'Remove from schedule' }))
    await sayYes(user, 'Yes, remove it')
    expect(
      await screen.findByRole('button', { name: 'Undo' }),
    ).toBeInTheDocument()
    const menu = screen.getByRole('navigation', { name: 'Admin' })
    await user.click(within(menu).getByRole('link', { name: 'Today' }))
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    expect(screen.getByRole('status')).toBeEmptyDOMElement()
  })
})

describe('today: setting the status', () => {
  it('asks before changing the status, so a stray tap changes nothing (user, 2026-12-31)', async () => {
    const user = await open({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-10T14:00:00Z' },
    })
    await user.click(screen.getByRole('button', { name: 'Closed: wet' }))
    const ask = screen.getByRole('alertdialog', {
      name: 'Change the track to Closed – wet track?',
    })
    expect(ask).toHaveAccessibleDescription(
      'Riders see it on the site right away. Phones with track alerts are told within a few minutes, unless you change it back first.',
    )
    // Keeping it is the answer ready to tap.
    const keep = within(ask).getByRole('button', { name: 'Keep it as it is' })
    expect(keep).toHaveFocus()
    await user.click(keep)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(site.calls.some((c) => c.path === '/admin/api/status')).toBe(false)
    expect(screen.getByRole('button', { name: 'Open' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('closes the track for a wet track once asked', async () => {
    const user = await open({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-10T14:00:00Z' },
    })
    await pickStatus(user, 'Closed: wet')
    expect(site.calls).toContainEqual({
      method: 'POST',
      path: '/admin/api/status',
      body: { status: TrackStatus.CLOSED_WET },
    })
    expect(
      await screen.findByText('Saved: Closed – wet track, today at 8:00 am.'),
    ).toBeInTheDocument()
    const wet = screen.getByRole('button', { name: 'Closed: wet' })
    expect(wet).toHaveAttribute('aria-pressed', 'true')
    // Back on the button tapped once saved, not lost to the page.
    await waitFor(() => expect(wet).toHaveFocus())
  })

  it('closes with fence alerts unless the box is unticked (D47)', async () => {
    const fence: AdminFence = {
      settings: DEFAULT_FENCE_SETTINGS,
      state: {
        isOn: false,
        reason: FenceReason.OPEN,
        status: null,
        pausedUntil: null,
        nightlyEnd: null,
      },
      pickedCameras: 1,
      signedIn: true,
      alertsHeldUntil: null,
    }
    const user = await open({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-10T14:00:00Z' },
      fence,
    })
    const box = await screen.findByRole('checkbox', {
      name: 'Fence alerts and clips while closed',
    })
    expect(box).toBeChecked()
    await user.click(box)
    await pickStatus(user, 'Closed: work')
    expect(site.calls).toContainEqual({
      method: 'POST',
      path: '/admin/api/status',
      body: { status: TrackStatus.CLOSED_TRACK_WORK, fenceAlerts: false },
    })
    // Ticked again while closed: saved at once, for this closure.
    await user.click(box)
    expect(
      await screen.findByText(
        'Saved: fence alerts on while the track is closed.',
      ),
    ).toBeInTheDocument()
    expect(site.fence?.settings.isOnWhenClosed).toBe(true)
  })

  it('refreshes the time when the current status is set again', async () => {
    const user = await open({
      status: {
        status: TrackStatus.CLOSED_WET,
        changedAt: '2026-12-10T14:00:00Z',
      },
    })
    const status = screen.getByRole('region', { name: 'Track status' })
    expect(status).toHaveTextContent('Set yesterday at 8:00 am')
    // Nothing changes for riders, so it doesn't ask.
    await user.click(screen.getByRole('button', { name: 'Closed: wet' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(
      await screen.findByText(/Saved: Closed – wet track/),
    ).toBeInTheDocument()
    expect(status).toHaveTextContent('Set today at 8:00 am')
  })

  it("says what went wrong when it can't save", async () => {
    const user = await open()
    site.failNext.set('/admin/api/status', 'Sign in to the admin page first.')
    await pickStatus(user, 'Open')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sign in to the admin page first.',
    )
  })

  it('leaves the next race to the Races tab (user, 2026-12-20)', async () => {
    await open({
      races: [{ date: '2026-12-19', ...RACE, name: 'Gold Cup', fee: 35 }],
    })
    expect(screen.getByRole('link', { name: 'Races' })).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: /Next race/ }),
    ).not.toBeInTheDocument()
    expect(screen.queryByText('Gold Cup')).not.toBeInTheDocument()
  })
})

/** The today, 7-day and 30-day boxes in a card: label, number, and any line under it. */
const totalsIn = (card: HTMLElement) =>
  [...card.querySelectorAll('.totals__item')].map((item) =>
    [...item.querySelectorAll('dt, dd')].map((part) => part.textContent),
  )
/** A count right now in the visitors card, as its row reads. */
const here = (card: HTMLElement, label: string) =>
  within(card).getByText(label).parentElement!

describe('today: visitors', () => {
  it('shows visits and visitors for today, the week and the month', async () => {
    await open({
      visits: {
        today: { visits: 12, visitors: 9 },
        week: { visits: 140, visitors: 96 },
        month: { visits: 610, visitors: 402 },
        alerts: 37,
        now: { site: 4, admin: 1 },
      },
    })
    expect(
      await screen.findByRole('heading', { name: 'Visitors' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('Getting alerts')).toHaveTextContent(
      /^Getting alerts$/,
    )
    expect(screen.getByText('Getting alerts').parentElement).toHaveTextContent(
      'Getting alerts37',
    )
    const card = screen.getByRole('region', { name: 'Visitors' })
    // Side by side, like the site updates' (user, 2026-12-15): the people,
    // with their visits under them.
    await waitFor(() =>
      expect(totalsIn(card)).toEqual([
        ['Today', '9', '12 visits'],
        ['Last 7 days', '96', '140 visits'],
        ['Last 30 days', '402', '610 visits'],
      ]),
    )
    // Who's on the site and the admin pages right now (user, 2026-12-14).
    expect(here(card, 'On the site now')).toHaveTextContent('On the site now4')
    expect(here(card, 'On the admin pages now')).toHaveTextContent(
      'On the admin pages now1',
    )
  })

  it('keeps the counts right now up to date, and says the admin page is open', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      await open()
      await screen.findByRole('heading', { name: 'Visitors' })
      const looks = () =>
        site.calls.filter(({ path }) => path === AdminPath.VISITS).length
      await waitFor(() => expect(looks()).toBe(1))
      expect(site.stillHere).toBe(1)
      site.visits = { ...site.visits, now: { site: 7, admin: 2 } }
      await vi.advanceTimersByTimeAsync(HERE_EVERY_MS)
      expect(looks()).toBe(2)
      expect(site.stillHere).toBe(2)
      const card = screen.getByRole('region', { name: 'Visitors' })
      await waitFor(() =>
        expect(here(card, 'On the site now')).toHaveTextContent(
          'On the site now7',
        ),
      )
      // A look that fails keeps the counts already shown (review, 2026-12-14).
      site.failNext.set(AdminPath.VISITS, 'Offline.')
      await vi.advanceTimersByTimeAsync(HERE_EVERY_MS)
      expect(looks()).toBe(3)
      expect(screen.queryByText("Couldn't load the visitor counts.")).toBeNull()
      expect(here(card, 'On the site now')).toHaveTextContent(
        'On the site now7',
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it("says so when the counts can't load", async () => {
    openAllSections()
    window.history.pushState(null, '', Path.ADMIN)
    site = fakeSite()
    site.failNext.set('/admin/api/visits', 'Sign in to the admin page first.')
    render(<AdminPage />)
    expect(
      await screen.findByText("Couldn't load the visitor counts."),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Visitors' }),
    ).toBeInTheDocument()
  })
})

describe('today: folded to its sections (user, 2026-12-20)', () => {
  const section = (name: RegExp | string) =>
    screen.getByRole('region', { name })
  const isOpen = (name: RegExp | string) =>
    section(name).querySelector('details')!.open
  // The header, with its line, is what shows while it's closed.
  const head = (name: RegExp | string) =>
    within(section(name).querySelector('summary')!)

  it('opens on the status and forecast, the rest a heading and a line each', async () => {
    const user = await open({}, Path.ADMIN, { folded: true })
    await screen.findByRole('heading', { name: 'Visitors' })
    expect(isOpen('Track forecast')).toBe(true)
    for (const name of [
      /^Practice/,
      'Track cameras',
      'Visitors',
      'Site updates',
    ])
      expect(isOpen(name)).toBe(false)
    // Closed, each says what's inside in a line.
    expect(
      head(/^Practice/).getByText('Not announced yet today.'),
    ).toBeVisible()
    expect(
      await head('Visitors').findByText('0 people today, 0 on the site now'),
    ).toBeVisible()
    expect(
      await head('Site updates').findByText(/releases? in the last 7 days$/),
    ).toBeVisible()
    // A tap on the heading opens it.
    await user.click(screen.getByRole('heading', { name: 'Visitors' }))
    expect(isOpen('Visitors')).toBe(true)
    expect(
      within(section('Visitors')).getByText('Getting alerts'),
    ).toBeVisible()
  })
})

describe('today: the closure log (user, 2026-12-30)', () => {
  const WET = TrackStatus.CLOSED_WET
  const WORK = TrackStatus.CLOSED_TRACK_WORK
  // 3:05 pm Monday, December 7, to 9:57 am Wednesday, December 9.
  const FINISHED = {
    id: 2,
    reason: WET,
    from: '2026-12-07T21:05:00.000Z',
    to: '2026-12-09T15:57:00.000Z',
  }
  // Since 6:40 am today.
  const GOING = {
    id: 5,
    reason: WORK,
    from: '2026-12-11T12:40:00.000Z',
    to: null,
  }
  const section = () => screen.getByRole('region', { name: 'Closure log' })
  const row = (text: RegExp) =>
    within(section())
      .getAllByRole('listitem')
      .find((item) => text.test(item.textContent ?? ''))!
  // A line opens to show when it ran and its buttons (user, 2026-12-30).
  const tap = (user: ReturnType<typeof userEvent.setup>, text: RegExp) =>
    user.click(within(row(text)).getByRole('button', { expanded: false }))

  // Oct 20 and Dec 1, besides Dec 7: no closures in November.
  const OCTOBER = {
    id: 1,
    reason: WORK,
    from: '2026-10-20T13:00:00.000Z',
    to: '2026-10-20T15:00:00.000Z',
  }
  const DECEMBER_1 = {
    id: 3,
    reason: WET,
    from: '2026-12-01T13:00:00.000Z',
    to: '2026-12-01T20:00:00.000Z',
  }
  const month = () => within(section()).getByRole('combobox', { name: 'Month' })

  // So the section stays short over the years (user, 2026-12-30).
  it('shows one month at a time, picked from the months with closures', async () => {
    const user = await open({ closures: [FINISHED, DECEMBER_1, OCTOBER] })
    await within(section()).findByText(/Dec 7, 3:05 pm/)
    expect(
      within(month())
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['December 2026 · 2', 'October 2026 · 1'])
    expect(month()).toHaveDisplayValue('December 2026 · 2')
    expect(within(section()).getAllByRole('listitem')).toHaveLength(2)
    // Named by the month each goes to, as on the riders' calendar.
    const arrows = within(section().querySelector('.closure-months')!)
    const [older, newer] = arrows.getAllByRole('button')
    expect(newer).toBeDisabled()
    expect(newer).toHaveAccessibleName('No newer month')
    expect(older).toHaveTextContent('‹ Oct')
    expect(older).toHaveAccessibleName('October 2026')
    await user.click(older)
    expect(month()).toHaveDisplayValue('October 2026 · 1')
    expect(within(section()).getAllByRole('listitem')).toHaveLength(1)
    expect(within(section()).getByText(/Oct 20, 8:00 am/)).toBeVisible()
    expect(older).toBeDisabled()
    expect(older).toHaveAccessibleName('No older month')
    // The arrow pressed is now off, so the picker keeps the focus.
    expect(month()).toHaveFocus()
    expect(newer).toHaveTextContent('Dec ›')
    expect(newer).toHaveAccessibleName('December 2026')
    await user.click(newer)
    expect(month()).toHaveDisplayValue('December 2026 · 2')
    expect(month()).toHaveFocus()
    // Picking another month closes the line that was open.
    await tap(user, /Dec 7,/)
    await user.selectOptions(month(), 'October 2026 · 1')
    await user.selectOptions(month(), 'December 2026 · 2')
    expect(within(section()).getAllByRole('listitem')).toHaveLength(2)
    expect(within(section()).queryByRole('button', { name: 'Edit' })).toBeNull()
  })

  it('leaves the focus on an arrow until it reaches the end', async () => {
    const september = {
      id: 0,
      reason: WET,
      from: '2026-09-05T13:00:00.000Z',
      to: '2026-09-05T15:00:00.000Z',
    }
    const user = await open({ closures: [FINISHED, OCTOBER, september] })
    await within(section()).findByText(/Dec 7, 3:05 pm/)
    const arrows = within(section().querySelector('.closure-months')!)
    const [older] = arrows.getAllByRole('button')
    await user.click(older)
    expect(month()).toHaveDisplayValue('October 2026 · 1')
    expect(older).toHaveFocus()
    await user.click(older)
    expect(month()).toHaveDisplayValue('September 2026 · 1')
    expect(month()).toHaveFocus()
  })

  it('opens a line to show when the closure ran, and its buttons', async () => {
    const user = await open({ closures: [FINISHED, DECEMBER_1] })
    await within(section()).findByText(/Dec 7, 3:05 pm/)
    const line = within(row(/Dec 7,/)).getByRole('button', {
      expanded: false,
    })
    expect(line).toHaveTextContent(/^Wet trackMon, Dec 7, 3:05 pm1 day/)
    // Read out with its parts apart.
    expect(line).toHaveAccessibleName(
      'Wet track, Mon, Dec 7, 3:05 pm, 1 day 18 hours',
    )
    expect(within(section()).queryByRole('button', { name: 'Edit' })).toBeNull()
    await user.click(line)
    expect(line).toHaveAttribute('aria-expanded', 'true')
    const open7 = row(/Dec 7,/)
    expect(open7).toHaveTextContent(
      'Mon, Dec 7, 3:05 pm to Wed, Dec 9, 9:57 am',
    )
    expect(within(open7).getByRole('button', { name: 'Edit' })).toBeVisible()
    expect(within(open7).getByRole('button', { name: 'Delete' })).toBeVisible()
    // One open at a time.
    await tap(user, /Dec 1,/)
    expect(line).toHaveAttribute('aria-expanded', 'false')
    expect(
      within(section()).getAllByRole('button', { name: 'Edit' }),
    ).toHaveLength(1)
    expect(row(/Dec 7,/)).not.toHaveTextContent('to Wed, Dec 9')
    // Tapped again, it closes.
    const dec1 = within(row(/Dec 1,/)).getByRole('button', { expanded: true })
    await user.click(dec1)
    expect(dec1).toHaveAttribute('aria-expanded', 'false')
    // A form left open doesn't come back when its line opens again.
    await user.click(line)
    await user.click(
      within(row(/Dec 7,/)).getByRole('button', { name: 'Edit' }),
    )
    await tap(user, /Dec 1,/)
    await tap(user, /Dec 7,/)
    expect(
      within(section()).queryByRole('group', { name: 'Fix the closure' }),
    ).toBeNull()
  })

  it('follows a fixed closure to its new month', async () => {
    // Another in December, so December still has closures after the fix.
    const later = {
      id: 4,
      reason: WORK,
      from: '2026-12-10T14:00:00.000Z',
      to: '2026-12-10T16:00:00.000Z',
    }
    const user = await open({ closures: [later, FINISHED, OCTOBER] })
    await within(section()).findByText(/Dec 7, 3:05 pm/)
    await tap(user, /Wet track/)
    await user.click(
      within(row(/Wet track/)).getByRole('button', { name: 'Edit' }),
    )
    const form = within(section()).getByRole('group', {
      name: 'Fix the closure',
    })
    fireEvent.change(within(form).getByLabelText('Closed, date'), {
      target: { value: '2026-11-30' },
    })
    await user.click(within(form).getByRole('button', { name: 'Save closure' }))
    await screen.findByText(
      'Saved. Riders see the fixed closure on the log and the chart.',
    )
    expect(month()).toHaveDisplayValue('November 2026 · 1')
    expect(row(/Wet track/)).toHaveTextContent(
      'Mon, Nov 30, 3:05 pm to Wed, Dec 9, 9:57 am',
    )
  })

  // A save in the newest month doesn't hold the section there.
  it('still opens on a new month once a fix has saved', async () => {
    const user = await open({ closures: [FINISHED] })
    await within(section()).findByText(/Dec 7, 3:05 pm/)
    await tap(user, /Wet track/)
    await user.click(
      within(row(/Wet track/)).getByRole('button', { name: 'Edit' }),
    )
    const form = within(section()).getByRole('group', {
      name: 'Fix the closure',
    })
    await user.click(within(form).getByRole('button', { name: 'Track work' }))
    await user.click(within(form).getByRole('button', { name: 'Save closure' }))
    await screen.findByText(
      'Saved. Riders see the fixed closure on the log and the chart.',
    )
    // A closure in a new month, asked for again as the status changes.
    site.closures = [
      { id: 9, reason: WET, from: '2027-01-02T13:00:00.000Z', to: null },
      ...site.closures,
    ]
    await pickStatus(user, 'Closed: wet')
    await waitFor(() => expect(month()).toHaveDisplayValue('January 2027 · 1'))
  })

  it('goes to the newest month once the one shown has no closures left', async () => {
    const september = {
      id: 0,
      reason: WET,
      from: '2026-09-05T13:00:00.000Z',
      to: '2026-09-05T15:00:00.000Z',
    }
    const user = await open({ closures: [FINISHED, OCTOBER, september] })
    await within(section()).findByText(/Dec 7, 3:05 pm/)
    await user.selectOptions(month(), 'October 2026 · 1')
    await tap(user, /Track work/)
    await user.click(
      within(row(/Track work/)).getByRole('button', { name: 'Delete' }),
    )
    await user.click(
      within(section()).getByRole('button', { name: 'Delete closure' }),
    )
    await screen.findByText('Deleted the closure.')
    expect(month()).toHaveDisplayValue('December 2026 · 1')
    expect(
      within(month())
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['December 2026 · 1', 'September 2026 · 1'])
    expect(within(section()).getByText(/Dec 7, 3:05 pm/)).toBeVisible()
  })

  it('folds to a line saying how many there are', async () => {
    await open({ closures: [FINISHED] }, Path.ADMIN, { folded: true })
    const head = within(section().querySelector('summary')!)
    expect(await head.findByText('1 closure on the log')).toBeVisible()
  })

  it("fixes a closure's reason and times", async () => {
    const user = await open({ closures: [FINISHED], since: FINISHED.from })
    const wet = await within(section()).findByText(/Dec 7, 3:05 pm/)
    await user.click(
      within(wet.closest('li')!).getByRole('button', { expanded: false }),
    )
    await user.click(
      within(wet.closest('li')!).getByRole('button', { name: 'Edit' }),
    )
    const form = within(section()).getByRole('group', {
      name: 'Fix the closure',
    })
    expect(within(form).getByLabelText('Closed, date')).toHaveValue(
      '2026-12-07',
    )
    expect(within(form).getByLabelText('Closed, time')).toHaveValue('15:05')
    expect(within(form).getByLabelText('Reopened, date')).toHaveValue(
      '2026-12-09',
    )
    expect(within(form).getByLabelText('Reopened, time')).toHaveValue('09:57')
    await user.click(within(form).getByRole('button', { name: 'Track work' }))
    fireEvent.change(within(form).getByLabelText('Closed, time'), {
      target: { value: '16:30' },
    })
    await user.click(within(form).getByRole('button', { name: 'Save closure' }))
    expect(site.calls).toContainEqual({
      method: 'POST',
      path: '/admin/api/closures/2',
      body: {
        reason: WORK,
        from: '2026-12-07T22:30:00.000Z',
        to: '2026-12-09T15:57:00.000Z',
      },
    })
    expect(
      await screen.findByText(
        'Saved. Riders see the fixed closure on the log and the chart.',
      ),
    ).toBeVisible()
    expect(row(/Track work/)).toHaveTextContent(
      'Mon, Dec 7, 4:30 pm to Wed, Dec 9, 9:57 am',
    )
    expect(
      within(section()).queryByRole('group', { name: 'Fix the closure' }),
    ).toBeNull()
  })

  // Kept to the second, the form only to the minute (found in the browser).
  it('keeps a time not changed exactly as it was', async () => {
    const kept = {
      ...FINISHED,
      from: '2026-12-07T21:05:31.250Z',
      to: '2026-12-09T15:57:44.000Z',
    }
    const user = await open({ closures: [kept] })
    await within(section()).findByText(/Dec 7, 3:05 pm/)
    await tap(user, /Wet track/)
    await user.click(
      within(row(/Wet track/)).getByRole('button', { name: 'Edit' }),
    )
    const form = within(section()).getByRole('group', {
      name: 'Fix the closure',
    })
    fireEvent.change(within(form).getByLabelText('Reopened, time'), {
      target: { value: '10:15' },
    })
    await user.click(within(form).getByRole('button', { name: 'Save closure' }))
    expect(site.calls).toContainEqual({
      method: 'POST',
      path: '/admin/api/closures/2',
      body: {
        reason: WET,
        from: '2026-12-07T21:05:31.250Z',
        to: '2026-12-09T16:15:00.000Z',
      },
    })
  })

  it('says why a fix was turned away, and keeps the form', async () => {
    const user = await open({ closures: [FINISHED] })
    await within(section()).findByText(/Dec 7, 3:05 pm/)
    await tap(user, /Wet track/)
    await user.click(
      within(row(/Wet track/)).getByRole('button', { name: 'Edit' }),
    )
    const form = within(section()).getByRole('group', {
      name: 'Fix the closure',
    })
    fireEvent.change(within(form).getByLabelText('Reopened, date'), {
      target: { value: '2026-12-06' },
    })
    await user.click(within(form).getByRole('button', { name: 'Save closure' }))
    expect(await screen.findByText(ClosureProblem.ORDER)).toBeVisible()
    expect(
      site.calls.some((c) => c.path.startsWith('/admin/api/closures/')),
    ).toBe(false)
    await user.click(within(form).getByRole('button', { name: 'Cancel' }))
    expect(
      within(section()).queryByRole('group', { name: 'Fix the closure' }),
    ).toBeNull()
  })

  it('asks before deleting one, then takes it off', async () => {
    const user = await open({ closures: [FINISHED] })
    await within(section()).findByText(/Dec 7, 3:05 pm/)
    await tap(user, /Wet track/)
    await user.click(
      within(row(/Wet track/)).getByRole('button', { name: 'Delete' }),
    )
    expect(
      within(section()).getByText(
        'Delete this closure? It comes off the log and the chart for good.',
      ),
    ).toBeVisible()
    await user.click(within(section()).getByRole('button', { name: 'Keep it' }))
    expect(site.calls.some((c) => c.method === 'DELETE')).toBe(false)
    await user.click(
      within(row(/Wet track/)).getByRole('button', { name: 'Delete' }),
    )
    await user.click(
      within(section()).getByRole('button', { name: 'Delete closure' }),
    )
    expect(site.calls).toContainEqual({
      method: 'DELETE',
      path: '/admin/api/closures/2',
      body: undefined,
    })
    expect(await screen.findByText('Deleted the closure.')).toBeVisible()
    expect(within(section()).getByText('No closures yet.')).toBeVisible()
  })

  // A reload started before a fix answers after it (review, 2026-12-30).
  it("doesn't show a log older than the last fix", async () => {
    const user = await open({
      closures: [GOING, FINISHED],
      status: { status: WORK, changedAt: GOING.from },
    })
    await within(section()).findByText(/Dec 11, 6:40 am/)
    let release = () => {}
    site.holdClosures = new Promise((done) => (release = done))
    // Fixing the start moves the status's time, so the log is asked again.
    await tap(user, /Still closed/)
    await user.click(
      within(row(/Still closed/)).getByRole('button', { name: 'Edit' }),
    )
    let form = within(section()).getByRole('group', { name: 'Fix the closure' })
    fireEvent.change(within(form).getByLabelText('Closed, time'), {
      target: { value: '06:30' },
    })
    await user.click(within(form).getByRole('button', { name: 'Save closure' }))
    await within(section()).findByText(/Since Fri, Dec 11, 6:30 am/)
    // A second fix before that answers.
    await tap(user, /Wet track/)
    await user.click(
      within(row(/Wet track/)).getByRole('button', { name: 'Edit' }),
    )
    form = within(section()).getByRole('group', { name: 'Fix the closure' })
    await user.click(within(form).getByRole('button', { name: 'Track work' }))
    await user.click(within(form).getByRole('button', { name: 'Save closure' }))
    await waitFor(() =>
      expect(within(section()).queryByText(/Wet track/)).toBeNull(),
    )
    site.holdClosures = null
    await act(async () => release())
    await act(async () => {})
    expect(within(section()).queryByText(/Wet track/)).toBeNull()
  })

  // The status set on Today asks the log again; a fix comes between.
  const askedAgainWhileFixing = async (fixWorks: boolean) => {
    const user = await open({ closures: [FINISHED] })
    await within(section()).findByText(/Dec 7, 3:05 pm/)
    let release = () => {}
    site.holdClosures = new Promise((done) => (release = done))
    site.closures = [GOING, FINISHED]
    await pickStatus(user, 'Closed: work')
    await tap(user, /Wet track/)
    await user.click(
      within(row(/Wet track/)).getByRole('button', { name: 'Edit' }),
    )
    const form = within(section()).getByRole('group', {
      name: 'Fix the closure',
    })
    if (!fixWorks) site.failNext.set('/admin/api/closures/2', 'Not now.')
    await user.click(within(form).getByRole('button', { name: 'Save closure' }))
    await screen.findByText(
      fixWorks
        ? 'Saved. Riders see the fixed closure on the log and the chart.'
        : 'Not now.',
    )
    return async () => {
      site.holdClosures = null
      await act(async () => release())
      await act(async () => {})
    }
  }

  it('still takes the log asked for before a fix that was turned away', async () => {
    const letGo = await askedAgainWhileFixing(false)
    await letGo()
    expect(within(section()).getByText('Still closed')).toBeVisible()
  })

  it("doesn't call the log unloaded when a reload asked before a fix fails", async () => {
    const letGo = await askedAgainWhileFixing(true)
    site.failClosures = true
    await letGo()
    expect(
      within(section()).queryByText("Couldn't load the closure log."),
    ).toBeNull()
  })

  // The log a fix gives back is loaded (review, 2026-12-30).
  it('takes back "couldn\'t load" once a fix saves', async () => {
    const user = await open({ closures: [FINISHED] })
    await within(section()).findByText(/Dec 7, 3:05 pm/)
    site.failClosures = true
    await pickStatus(user, 'Closed: work')
    expect(await within(section()).findByRole('alert')).toHaveTextContent(
      "Couldn't load the closure log.",
    )
    site.failClosures = false
    await tap(user, /Wet track/)
    await user.click(
      within(row(/Wet track/)).getByRole('button', { name: 'Edit' }),
    )
    const form = within(section()).getByRole('group', {
      name: 'Fix the closure',
    })
    await user.click(within(form).getByRole('button', { name: 'Track work' }))
    await user.click(within(form).getByRole('button', { name: 'Save closure' }))
    await screen.findByText(
      'Saved. Riders see the fixed closure on the log and the chart.',
    )
    expect(within(section()).queryByRole('alert')).toBeNull()
  })

  it('lets the closure going on now have its reason or start fixed, but not be deleted', async () => {
    const user = await open({
      closures: [GOING, FINISHED],
      status: { status: WORK, changedAt: GOING.from },
    })
    await within(section()).findByText(/Dec 11, 6:40 am/)
    await tap(user, /Still closed/)
    const going = row(/Still closed/)
    expect(within(going).queryByRole('button', { name: 'Delete' })).toBeNull()
    await user.click(within(going).getByRole('button', { name: 'Edit' }))
    const form = within(section()).getByRole('group', {
      name: 'Fix the closure',
    })
    expect(within(form).queryByLabelText('Reopened, date')).toBeNull()
    expect(
      within(form).getByText(
        'The closure going on now can have its reason or start fixed. To reopen, use the status buttons on Today.',
      ),
    ).toBeVisible()
    await user.click(within(form).getByRole('button', { name: 'Wet track' }))
    await user.click(within(form).getByRole('button', { name: 'Save closure' }))
    expect(site.calls).toContainEqual({
      method: 'POST',
      path: '/admin/api/closures/5',
      body: { reason: WET, from: GOING.from, to: null },
    })
    // The status card follows.
    expect(
      await within(
        screen.getByRole('region', { name: 'Track status' }),
      ).findByText('Wet track'),
    ).toBeVisible()
  })
})

describe('today: practice', () => {
  const practiceTime = async (
    user: ReturnType<typeof userEvent.setup>,
    label: 'Starts' | 'Ends',
  ) => {
    if (!screen.queryByRole('group', { name: 'Practice times' })) {
      await user.click(screen.getByRole('button', { name: 'Change times' }))
    }
    return within(
      screen.getByRole('group', { name: 'Practice times' }),
    ).getByLabelText(label)
  }

  it("announces today's practice at the usual times", async () => {
    const user = await open()
    expect(screen.getByText('Not announced yet today.')).toBeInTheDocument()
    // The times stay out of the way until asked for.
    expect(screen.queryByRole('group', { name: 'Practice times' })).toBeNull()
    expect(await practiceTime(user, 'Starts')).toHaveValue('17:00')
    expect(await practiceTime(user, 'Ends')).toHaveValue('19:00')
    await user.click(practiceChoice('On'))
    expect(site.calls).toContainEqual({
      method: 'POST',
      path: '/admin/api/practice',
      body: { isOn: true, start: '17:00', end: '19:00' },
    })
    expect(
      await screen.findByText(
        'Saved. Practice is on tonight, 5:00 pm to 7:00 pm.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Practice is on tonight, 5:00 pm to 7:00 pm.'),
    ).toBeInTheDocument()
    expect(practiceChoice('On')).toHaveAttribute('aria-pressed', 'true')
    expect(practiceChoice('Off')).toHaveAttribute('aria-pressed', 'false')
    expect(practiceChoice('Say nothing')).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('cancels it', async () => {
    const user = await open({
      practice: {
        date: '2026-12-11',
        start: '17:30',
        end: '19:00',
        isOn: true,
      },
    })
    expect(await practiceTime(user, 'Starts')).toHaveValue('17:30')
    expect(practiceChoice('On')).toHaveAttribute('aria-pressed', 'true')
    expect(practiceChoice('Say nothing')).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await user.click(practiceChoice('Off'))
    expect(lastChange()?.body).toEqual({
      isOn: false,
      start: '17:30',
      end: '19:00',
    })
    expect(
      await screen.findByText('Saved. No practice tonight.'),
    ).toBeInTheDocument()
    expect(screen.getByText('No practice tonight.')).toBeInTheDocument()
    expect(practiceChoice('Off')).toHaveAttribute('aria-pressed', 'true')
    expect(practiceChoice('On')).toHaveAttribute('aria-pressed', 'false')
  })

  it('takes back what was said today, as if nothing was', async () => {
    const user = await open({
      practice: {
        date: '2026-12-11',
        start: '17:00',
        end: '19:00',
        isOn: false,
      },
    })
    await user.click(practiceChoice('Say nothing'))
    expect(lastChange()).toEqual({
      method: 'DELETE',
      path: '/admin/api/practice',
    })
    expect(
      await screen.findByText(
        "Cleared. The front page doesn't mention practice today.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Not announced yet today.')).toBeInTheDocument()
    expect(practiceChoice('Off')).toHaveAttribute('aria-pressed', 'false')
    expect(practiceChoice('Say nothing')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('says nothing until practice is announced', async () => {
    const user = await open()
    expect(practiceChoice('Say nothing')).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(practiceChoice('Say nothing'))
    expect(site.calls.some((c) => c.method !== 'GET')).toBe(false)
  })

  it('offers a post to tell riders, after a change', async () => {
    const user = await open()
    expect(screen.queryByText('Tell riders?')).toBeNull()
    await user.click(practiceChoice('On'))
    expect(await screen.findByText('Tell riders?')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See the post' })).toHaveAttribute(
      'href',
      Path.ADMIN_POSTS,
    )
  })

  it('offers a post after the status changes too', async () => {
    const user = await open()
    await pickStatus(user, 'Closed: wet')
    expect(await screen.findByText('Tell riders?')).toBeInTheDocument()
  })

  it("doesn't offer a post for a change that didn't save", async () => {
    const user = await open()
    site.failNext.set('/admin/api/practice', 'Sign in to the admin page first.')
    await user.click(practiceChoice('On'))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText('Tell riders?')).toBeNull()
  })

  it('keeps offering the post for an earlier change', async () => {
    const user = await open({
      practice: {
        date: '2026-12-11',
        start: '17:00',
        end: '19:00',
        isOn: true,
      },
    })
    await pickStatus(user, 'Closed: wet')
    expect(await screen.findByText('Tell riders?')).toBeInTheDocument()
    // Taking practice back, or a save that fails, doesn't undo the closure.
    site.failNext.set('/admin/api/practice', 'Sign in to the admin page first.')
    await user.click(practiceChoice('Off'))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByText('Tell riders?')).toBeInTheDocument()
    await user.click(practiceChoice('Say nothing'))
    expect(
      await screen.findByText(
        "Cleared. The front page doesn't mention practice today.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Tell riders?')).toBeInTheDocument()
  })

  it('says the closure still shows when practice is on', async () => {
    const user = await open({
      status: {
        status: TrackStatus.CLOSED_WET,
        changedAt: '2026-12-11T13:00:00Z',
      },
    })
    await user.click(practiceChoice('On'))
    expect(
      await screen.findByText(
        'Saved. Practice is on tonight, 5:00 pm to 7:00 pm. The track is set to closed, so the front page shows that: set it to Open to show practice.',
      ),
    ).toBeInTheDocument()
  })

  it('needs the practice times in order', async () => {
    const user = await open()
    const ends = await practiceTime(user, 'Ends')
    await user.clear(ends)
    await user.type(ends, '1600')
    await user.click(practiceChoice('On'))
    expect(screen.getByRole('alert')).toHaveTextContent(PracticeProblem.ORDER)
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
  })
})

describe('races: the calendar and what is coming up', () => {
  it('lists only the next few races, and opens one to see it', async () => {
    const dates = ['2026-12-12', '2026-12-19', '2026-12-26', '2027-01-09']
    const user = await openRaces({
      races: dates.map((date) => ({ date, ...RACE })),
    })
    const comingUp = screen.getByRole('list', { name: 'Coming up' })
    expect(within(comingUp).getAllByRole('listitem')).toHaveLength(3)
    expect(comingUp).not.toHaveTextContent('January 9')
    const race = await openRace(user, /December 19/)
    expect(sheet()).toHaveTextContent('Saturday, December 19')
    expect(race.getByLabelText('Starts')).toHaveValue('09:00')
  })

  it('marks race days on the month, and a tap on one opens it', async () => {
    const user = await openRaces({
      races: [{ date: '2026-12-19', ...RACE, name: 'Gold Cup' }],
    })
    expect(
      screen.getByRole('heading', { name: 'December 2026' }),
    ).toBeInTheDocument()
    await user.click(day(/^Saturday, December 19, race: Gold Cup/))
    expect(screen.getByRole('dialog', { name: 'Gold Cup' })).toBeInTheDocument()
  })

  it("doesn't touch past days, and moves on to the next month", async () => {
    const user = await openRaces()
    expect(
      screen.queryByRole('button', { name: /^Saturday, December 5/ }),
    ).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(
      screen.getByRole('heading', { name: 'January 2027' }),
    ).toBeInTheDocument()
    expect(day(/^Saturday, January 2: add a race$/)).toBeEnabled()
  })

  it('says when no races are scheduled', async () => {
    await openRaces()
    expect(screen.getByText('No races coming up.')).toBeInTheDocument()
  })
})

describe('races: makeups (user, 2026-12-15; D42)', () => {
  it('says a makeup is one, and which race it makes up, in Coming up and its sheet', async () => {
    const user = await openRaces({
      races: [
        {
          date: '2026-12-12',
          ...RACE,
          state: RaceState.POSTPONED,
          postponedTo: '2026-12-19',
        },
        { date: '2026-12-19', ...RACE, makeupFor: '2026-12-12' },
      ],
    })
    const comingUp = screen.getByRole('list', { name: 'Coming up' })
    expect(comingUp).toHaveTextContent('Makeup race')
    expect(comingUp).toHaveTextContent(
      'Makeup for the race on Saturday, December 12',
    )
    const race = await openRace(user, /Makeup race/)
    expect(
      screen.getByRole('dialog', { name: 'Makeup race' }),
    ).toBeInTheDocument()
    expect(
      race.getByText('Makeup for the race on Saturday, December 12'),
    ).toBeVisible()
  })
})

// A filter for postponed races not made up yet, past ones too (user,
// 2026-12-15): once their day passes they leave Coming up.
describe('races: still to make up', () => {
  const OWED = [
    {
      date: '2026-11-28',
      ...RACE,
      state: RaceState.POSTPONED,
      postponedTo: '2026-12-19',
    },
    { date: '2026-12-05', ...RACE, state: RaceState.POSTPONED },
    { date: '2026-12-19', ...RACE, makeupFor: '2026-11-28' },
  ]

  it('lists postponed races not made up yet, past ones too, a tap from their sheet', async () => {
    const user = await openRaces({ races: OWED })
    const filter = await screen.findByRole('button', {
      name: RaceListWords.toMakeUp(2),
    })
    expect(
      screen.getByRole('button', { name: RaceListWords.COMING_UP }),
    ).toHaveAttribute('aria-pressed', 'true')
    await user.click(filter)
    expect(filter).toHaveAttribute('aria-pressed', 'true')
    const owed = screen.getByRole('list', { name: RaceListWords.TO_MAKE_UP })
    expect(owed).toHaveTextContent('Saturday, November 28')
    expect(owed).toHaveTextContent('Saturday, December 5')
    expect(owed).not.toHaveTextContent('Makeup for')
    await user.click(within(owed).getByRole('button', { name: /December 5/ }))
    // Its sheet, ready to set the new date it's made up on.
    expect(
      inSheet().getByRole('button', { name: 'Set the new date…' }),
    ).toBeVisible()
  })

  it('offers no filter when every postponed race is made up', async () => {
    await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    await screen.findByRole('list', { name: 'Coming up' })
    // Give the look-up its turn, then check it added nothing.
    await waitFor(() =>
      expect(site.calls).toContainEqual(
        expect.objectContaining({ path: AdminPath.TO_MAKE_UP }),
      ),
    )
    expect(
      screen.queryByRole('button', {
        name: new RegExp(RaceListWords.TO_MAKE_UP),
      }),
    ).not.toBeInTheDocument()
  })
})

describe('races: sending them to USA BMX (user, 2026-12-14; D41)', () => {
  const ALL_THERE =
    "Every local race coming up is on USA BMX, and USA BMX has none that aren't here."
  const card = () => within(screen.getByRole('region', { name: 'USA BMX' }))
  const pane = () => within(screen.getByRole('dialog', { name: 'USA BMX' }))
  const items = (section: string) =>
    within(pane().getByRole('list', { name: section }))
      .getAllByRole('listitem')
      .map((item) => item.textContent)

  it('counts both ways on the card, and opens a pane listing them (user, 2026-12-15)', async () => {
    const user = await openRaces({
      races: [
        { date: '2026-12-19', ...RACE },
        { date: '2026-12-26', ...RACE },
        { date: '2027-01-02', ...RACE },
        { date: '2027-01-09', ...RACE, points: RacePoints.TRIPLE },
      ],
      usaBmx: new Set(['2026-12-19', '2027-01-16']),
    })
    await user.click(
      await card().findByRole('button', {
        name: "2 local races here aren't on USA BMX yet",
      }),
    )
    expect(items('Here, not on USA BMX')).toEqual([
      'Saturday, December 26',
      'Saturday, January 2',
    ])
    expect(items('On USA BMX, not here')).toEqual([
      'Saturday, January 16Cancel on USA BMX',
    ])
    await user.click(pane().getByRole('button', { name: 'Close' }))
    await user.click(
      card().getByRole('button', { name: "1 race on USA BMX isn't here" }),
    )
    expect(
      pane().getByRole('list', { name: 'On USA BMX, not here' }),
    ).toBeVisible()
  })

  it('sends them from the pane one at a time, each shown as it goes', async () => {
    const user = await openRaces({
      races: [
        { date: '2026-12-19', ...RACE },
        { date: '2026-12-26', ...RACE },
      ],
      usaBmx: new Set(),
    })
    await user.click(
      await card().findByRole('button', {
        name: "2 local races here aren't on USA BMX yet",
      }),
    )
    await user.click(
      pane().getByRole('button', { name: 'Send 2 races to USA BMX' }),
    )
    await waitFor(() =>
      expect(items('Here, not on USA BMX')).toEqual([
        'Saturday, December 19On USA BMX now',
        'Saturday, December 26On USA BMX now',
      ]),
    )
    expect(
      site.calls
        .filter((c) => c.path === USA_BMX_RACES_PATH)
        .map((c) => c.body),
    ).toEqual([{ dates: ['2026-12-19'] }, { dates: ['2026-12-26'] }])
    expect(site.usaBmx).toEqual(new Set(['2026-12-19', '2026-12-26']))
    expect(await card().findByText(ALL_THERE)).toBeTruthy()
  })

  it('cancels on USA BMX a race not here, once the admin says yes', async () => {
    const user = await openRaces({
      races: [{ date: '2026-12-19', ...RACE }],
      usaBmx: new Set(['2026-12-19', '2027-01-16']),
    })
    await user.click(
      await card().findByRole('button', {
        name: "1 race on USA BMX isn't here",
      }),
    )
    await user.click(pane().getByRole('button', { name: 'Cancel on USA BMX' }))
    expect(
      pane().getByText('Cancel Saturday, January 16 on USA BMX?'),
    ).toBeVisible()
    await user.click(pane().getByRole('button', { name: 'Keep it' }))
    expect(site.usaBmx!.has('2027-01-16')).toBe(true)
    await user.click(pane().getByRole('button', { name: 'Cancel on USA BMX' }))
    await user.click(pane().getByRole('button', { name: 'Yes, cancel it' }))
    await waitFor(() =>
      expect(items('On USA BMX, not here')).toEqual([
        'Saturday, January 16Cancelled on USA BMX',
      ]),
    )
    expect(lastChange()).toEqual({
      method: 'POST',
      path: USA_BMX_CANCEL_PATH,
      body: { dates: ['2027-01-16'] },
    })
    expect(site.usaBmx).toEqual(new Set(['2026-12-19']))
    expect(await card().findByText(ALL_THERE)).toBeTruthy()
  })

  it('says when one fails, and stops there', async () => {
    const user = await openRaces({
      races: [
        { date: '2026-12-19', ...RACE },
        { date: '2026-12-26', ...RACE },
      ],
      usaBmx: new Set(),
    })
    site.failNext.set(USA_BMX_RACES_PATH, "Couldn't reach USA BMX. Try again.")
    await user.click(
      await card().findByRole('button', {
        name: "2 local races here aren't on USA BMX yet",
      }),
    )
    await user.click(
      pane().getByRole('button', { name: 'Send 2 races to USA BMX' }),
    )
    expect(
      await pane().findByText("Couldn't reach USA BMX. Try again."),
    ).toBeVisible()
    expect(items('Here, not on USA BMX')).toEqual([
      "Saturday, December 19Couldn't send",
      'Saturday, December 26',
    ])
  })
})

describe('races: adding', () => {
  it('adds a race on a tapped date, with the times of the next race', async () => {
    const user = await openRaces({
      races: [
        {
          date: '2026-12-12',
          ...RACE,
          practiceStart: '08:30',
          practiceEnd: '10:00',
        },
      ],
    })
    await user.click(day(/^Saturday, December 19: add a race$/))
    const race = within(screen.getByRole('dialog', { name: 'New race' }))
    expect(race.getByLabelText('Date')).toHaveValue('2026-12-19')
    expect(race.getByLabelText('Starts')).toHaveValue('08:30')
    await user.click(race.getByRole('button', { name: 'Add the race' }))
    expect(lastChange()).toEqual({
      method: 'POST',
      path: '/admin/api/races',
      body: {
        dates: ['2026-12-19'],
        ...SETUP,
        practiceStart: '08:30',
        practiceEnd: '10:00',
      },
    })
    expect(
      await screen.findByText('Added a race on Saturday, December 19.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(day(/^Saturday, December 19, race/)).toBeInTheDocument()
  })

  it('adds a race from the button, on the date picked', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-12', ...RACE }] })
    await user.click(screen.getByRole('button', { name: 'Add a race' }))
    const race = within(screen.getByRole('dialog', { name: 'New race' }))
    // The first Saturday from today without a race.
    expect(race.getByLabelText('Date')).toHaveValue('2026-12-19')
    await user.clear(race.getByLabelText('Date'))
    await user.type(race.getByLabelText('Date'), '2027-01-16')
    await user.type(race.getByLabelText(/^Race name/), 'Race For Life')
    await user.click(race.getByRole('button', { name: 'Add the race' }))
    expect(lastChange()?.body).toEqual({
      dates: ['2027-01-16'],
      ...SETUP,
      name: 'Race For Life',
    })
  })

  it("won't add a race on a date that already has one, or a past one", async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    await user.click(screen.getByRole('button', { name: 'Add a race' }))
    const race = inSheet()
    for (const date of ['2026-12-19', '2026-12-01']) {
      await user.clear(race.getByLabelText('Date'))
      await user.type(race.getByLabelText('Date'), date)
      await user.click(race.getByRole('button', { name: 'Add the race' }))
      expect(screen.getByRole('alert')).toBeInTheDocument()
    }
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('starts from the usual race times when none are scheduled', async () => {
    const user = await openRaces()
    await user.click(day(/^Saturday, December 19: add a race$/))
    expect(inSheet().getByLabelText('Starts')).toHaveValue(
      USUAL_RACE.practiceStart,
    )
    expect(inSheet().getByLabelText('Ends')).toHaveValue(USUAL_RACE.practiceEnd)
    await user.keyboard('{Escape}')
    await user.click(
      screen.getByRole('button', {
        name: 'Add a race every Saturday left in December',
      }),
    )
    expect(lastChange()?.body).toEqual({
      dates: ['2026-12-12', '2026-12-19', '2026-12-26'],
      ...SETUP,
      ...USUAL_RACE,
    })
  })

  it('needs the times before adding a race', async () => {
    const user = await openRaces()
    await user.click(day(/^Saturday, December 19: add a race$/))
    await user.clear(inSheet().getByLabelText('Starts'))
    await user.click(inSheet().getByRole('button', { name: 'Add the race' }))
    expect(screen.getByRole('alert')).toHaveTextContent(RaceProblem.TIME)
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('adds every Saturday left in the month, and counts them', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    await user.click(
      screen.getByRole('button', {
        name: 'Add a race every Saturday left in December',
      }),
    )
    expect(lastChange()).toEqual({
      method: 'POST',
      path: '/admin/api/races',
      body: { dates: ['2026-12-12', '2026-12-26'], ...SETUP },
    })
    expect(
      await screen.findByText('Added 2 races in December.'),
    ).toBeInTheDocument()
    await user.click(
      screen.getByRole('button', {
        name: 'Add a race every Saturday left in December',
      }),
    )
    expect(
      await screen.findByText(
        'Every Saturday left in December already has a race.',
      ),
    ).toBeInTheDocument()
  })
})

describe('races: the end of a month', () => {
  it('says when no Saturdays are left, rather than that they all have races', async () => {
    // Sunday, December 27, 2026.
    vi.setSystemTime(new Date('2026-12-27T15:00:00Z'))
    const user = await openRaces({ races: [{ date: '2027-01-09', ...RACE }] })
    await user.click(
      screen.getByRole('button', {
        name: 'Add a race every Saturday left in December',
      }),
    )
    expect(
      await screen.findByText('No Saturdays left in December.'),
    ).toBeInTheDocument()
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
  })
})

describe('races: changing one', () => {
  it("closes without saving from a Don't save button beside Save (user, 2026-12-15)", async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    // "Cancel" would read as cancelling the race, which is another button.
    expect(race.queryByRole('button', { name: 'Cancel' })).toBeNull()
    expect(race.getByRole('button', { name: 'Cancel the race' })).toBeVisible()
    await user.clear(race.getByLabelText('Starts'))
    await user.type(race.getByLabelText('Starts'), '0800')
    const cancel = race.getByRole('button', { name: "Don't save" })
    expect(cancel.parentElement).toBe(
      race.getByRole('button', { name: 'Save' }).parentElement,
    )
    await user.click(cancel)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('changes its times', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    await user.clear(race.getByLabelText('Starts'))
    await user.type(race.getByLabelText('Starts'), '0800')
    await user.click(race.getByRole('button', { name: 'Save' }))
    expect(lastChange()).toEqual({
      method: 'POST',
      path: '/admin/api/races',
      body: { dates: ['2026-12-19'], ...SETUP, practiceStart: '08:00' },
    })
    expect(
      await screen.findByText('Saved the race on Saturday, December 19.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  /** The race sheet's clinics, and one clinic opened in it to change. */
  const clinicsIn = (race: ReturnType<typeof inSheet>) =>
    within(race.getByRole('group', { name: 'Clinics first' }))
  const clinicLines = (race: ReturnType<typeof inSheet>) =>
    clinicsIn(race)
      .queryAllByRole('listitem')
      .map((line) => line.textContent)

  it('adds a clinic with Coach Donna, the hour before practice (user, 2026-12-31; D54)', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    expect(clinicLines(race)).toEqual([])
    await user.click(
      clinicsIn(race).getByRole('button', { name: 'Add a clinic' }),
    )
    const opened = within(race.getByRole('group', { name: 'Free clinic' }))
    expect(opened.getByLabelText('Coach')).toHaveValue('Coach Donna')
    expect(opened.getByLabelText('Starts')).toHaveValue('08:00')
    expect(opened.getByLabelText('Ends')).toHaveValue('09:00')
    expect(
      opened.getByText('Ends by 9:00 am, when practice & registration starts.'),
    ).toBeInTheDocument()
    await user.click(opened.getByRole('button', { name: 'Done' }))
    expect(race.queryByRole('group', { name: 'Free clinic' })).toBeNull()
    expect(clinicLines(race)).toEqual([
      'Free clinicWith Coach Donna, 8:00 am to 9:00 amChange',
    ])
    // One of each kind.
    expect(
      clinicsIn(race).queryByRole('button', { name: 'Add a clinic' }),
    ).toBeNull()
    await user.click(race.getByRole('button', { name: 'Save' }))
    expect(lastChange()?.body).toEqual({
      dates: ['2026-12-19'],
      ...SETUP,
      clinics: [newClinic(ClinicKind.CLINIC, '08:00', '09:00')],
    })
  })

  it('adds a strider clinic with no coach, at any time before practice (D54)', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    await user.click(
      clinicsIn(race).getByRole('button', { name: 'Add a strider clinic' }),
    )
    const opened = within(
      race.getByRole('group', { name: 'Free strider clinic' }),
    )
    const coach = opened.getByLabelText('Coach')
    expect(coach).toHaveValue('')
    expect(coach).toHaveAttribute('placeholder', "Who's teaching, if you know")
    await user.clear(opened.getByLabelText('Starts'))
    await user.type(opened.getByLabelText('Starts'), '0815')
    await user.clear(opened.getByLabelText('Ends'))
    await user.type(opened.getByLabelText('Ends'), '0845')
    await user.click(opened.getByRole('button', { name: 'Done' }))
    expect(clinicLines(race)).toEqual([
      'Free strider clinic8:15 am to 8:45 amChange',
    ])
    await user.click(race.getByRole('button', { name: 'Save' }))
    expect(lastChange()?.body).toEqual({
      dates: ['2026-12-19'],
      ...SETUP,
      clinics: [newClinic(ClinicKind.STRIDER, '08:15', '08:45')],
    })
  })

  it("changes a saved clinic's coach, and removes another (D54)", async () => {
    const user = await openRaces({
      races: [
        {
          date: '2026-12-19',
          ...RACE,
          clinics: [
            newClinic(ClinicKind.STRIDER, '07:30', '08:00'),
            newClinic(ClinicKind.CLINIC, '08:00', '09:00'),
          ],
        },
      ],
    })
    const race = await openRace(user, /December 19/)
    // Earliest first, and no more to add.
    expect(clinicLines(race)).toEqual([
      'Free strider clinic7:30 am to 8:00 amChange',
      'Free clinicWith Coach Donna, 8:00 am to 9:00 amChange',
    ])
    expect(clinicsIn(race).queryByRole('button', { name: /^Add/ })).toBeNull()
    const [strider, clinic] = clinicsIn(race).getAllByRole('button', {
      name: 'Change',
    })
    await user.click(strider)
    const opened = within(
      race.getByRole('group', { name: 'Free strider clinic' }),
    )
    await user.type(opened.getByLabelText('Coach'), 'Coach Sam')
    await user.click(opened.getByRole('button', { name: 'Done' }))
    await user.click(clinic)
    await user.click(
      within(race.getByRole('group', { name: 'Free clinic' })).getByRole(
        'button',
        { name: 'Remove this clinic' },
      ),
    )
    expect(clinicLines(race)).toEqual([
      'Free strider clinicWith Coach Sam, 7:30 am to 8:00 amChange',
    ])
    expect(
      clinicsIn(race).getByRole('button', { name: 'Add a clinic' }),
    ).toBeInTheDocument()
    await user.click(race.getByRole('button', { name: 'Save' }))
    expect(lastChange()?.body).toEqual({
      dates: ['2026-12-19'],
      ...SETUP,
      clinics: [
        {
          ...newClinic(ClinicKind.STRIDER, '07:30', '08:00'),
          coach: 'Coach Sam',
        },
      ],
    })
  })

  it('names no coach when the coach is emptied (D54)', async () => {
    const user = await openRaces({
      races: [
        {
          date: '2026-12-19',
          ...RACE,
          clinics: [newClinic(ClinicKind.CLINIC, '08:00', '09:00')],
        },
      ],
    })
    const race = await openRace(user, /December 19/)
    await user.click(clinicsIn(race).getByRole('button', { name: 'Change' }))
    await user.clear(race.getByLabelText('Coach'))
    await user.click(race.getByRole('button', { name: 'Save' }))
    expect(lastChange()?.body).toEqual({
      dates: ['2026-12-19'],
      ...SETUP,
      clinics: [
        { ...newClinic(ClinicKind.CLINIC, '08:00', '09:00'), coach: null },
      ],
    })
  })

  it('says a clinic has to end by practice, and saves nothing (D54)', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    await user.click(
      clinicsIn(race).getByRole('button', { name: 'Add a clinic' }),
    )
    const opened = within(race.getByRole('group', { name: 'Free clinic' }))
    await user.clear(opened.getByLabelText('Ends'))
    await user.type(opened.getByLabelText('Ends'), '0930')
    await user.click(race.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert')).toHaveTextContent(ClinicProblem.BEFORE)
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('names a race, and sets the fee in one tap', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    await user.type(race.getByLabelText(/^Race name/), '  Gold Cup ')
    const fees = within(race.getByRole('group', { name: 'Entry fee' }))
    await user.click(fees.getByRole('button', { name: '$35' }))
    expect(fees.getByRole('button', { name: '$35' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    // The amount is only typed for a fee that isn't a chip.
    expect(race.queryByLabelText('Amount ($)')).toBeNull()
    await user.click(race.getByRole('button', { name: 'Save' }))
    expect(lastChange()?.body).toEqual({
      dates: ['2026-12-19'],
      ...SETUP,
      name: 'Gold Cup',
      fee: 35,
    })
  })

  it("sets a race's points in one tap: single, double or triple (user, 2026-12-13)", async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    // One of three, always: a screen reader hears a choice, not a toggle.
    const points = within(race.getByRole('radiogroup', { name: 'Points' }))
    expect(
      points
        .getAllByRole('radio')
        .map((b) => [b.textContent, b.getAttribute('aria-checked')]),
    ).toEqual([
      ['Single', 'true'],
      ['Double', 'false'],
      ['Triple', 'false'],
    ])
    await user.click(points.getByRole('radio', { name: 'Triple' }))
    await user.click(points.getByRole('radio', { name: 'Triple' }))
    expect(points.getByRole('radio', { name: 'Triple' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    expect(points.getByRole('radio', { name: 'Single' })).toHaveAttribute(
      'aria-checked',
      'false',
    )
    await user.click(race.getByRole('button', { name: 'Save' }))
    expect(lastChange()?.body).toEqual({
      dates: ['2026-12-19'],
      ...SETUP,
      points: RacePoints.TRIPLE,
    })
  })

  it("shows a race's points when it's opened", async () => {
    const user = await openRaces({
      races: [{ date: '2026-12-19', ...RACE, points: RacePoints.DOUBLE }],
    })
    const race = await openRace(user, /December 19/)
    expect(
      within(race.getByRole('radiogroup', { name: 'Points' })).getByRole(
        'radio',
        { name: 'Double' },
      ),
    ).toHaveAttribute('aria-checked', 'true')
  })

  it("shows a race's name and fee, and clears them", async () => {
    const user = await openRaces({
      races: [{ date: '2026-12-19', ...RACE, name: 'Gold Cup', fee: 0 }],
    })
    const race = await openRace(user, /Gold Cup/)
    expect(race.getByLabelText(/^Race name/)).toHaveValue('Gold Cup')
    const free = race.getByRole('button', { name: 'Free' })
    expect(free).toHaveAttribute('aria-pressed', 'true')
    await user.clear(race.getByLabelText(/^Race name/))
    // Tapping the chosen fee again leaves the fee unset.
    await user.click(free)
    expect(free).toHaveAttribute('aria-pressed', 'false')
    await user.click(race.getByRole('button', { name: 'Save' }))
    expect(lastChange()?.body).toEqual({ dates: ['2026-12-19'], ...SETUP })
  })

  it('needs the fee in whole dollars', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    await user.click(race.getByRole('button', { name: 'Other…' }))
    const fee = race.getByLabelText('Amount ($)')
    for (const typo of ['10.5', '$35', 'abc']) {
      await user.clear(fee)
      await user.type(fee, typo)
      await user.click(race.getByRole('button', { name: 'Save' }))
      expect(screen.getByRole('alert')).toHaveTextContent(RaceProblem.FEE)
    }
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
    expect(fee).toHaveAccessibleDescription(
      'Whole dollars; 0 for free entry. Leave empty if not set.',
    )
  })

  it('shows a fee that has no chip as Other', async () => {
    const user = await openRaces({
      races: [{ date: '2026-12-19', ...RACE, fee: 15 }],
    })
    const race = await openRace(user, /December 19/)
    expect(race.getByRole('button', { name: 'Other…' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(race.getByLabelText('Amount ($)')).toHaveValue('15')
    await user.click(race.getByRole('button', { name: 'Save' }))
    expect(lastChange()?.body).toEqual({
      dates: ['2026-12-19'],
      ...SETUP,
      fee: 15,
    })
  })

  it('goes back to the chosen fee when Other is tapped again', async () => {
    const user = await openRaces({
      races: [{ date: '2026-12-19', ...RACE, fee: 35 }],
    })
    const race = await openRace(user, /December 19/)
    const other = race.getByRole('button', { name: 'Other…' })
    await user.click(other)
    expect(race.getByLabelText('Amount ($)')).toHaveValue('35')
    await user.click(other)
    expect(race.queryByLabelText('Amount ($)')).toBeNull()
    expect(race.getByRole('button', { name: '$35' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(race.getByRole('button', { name: 'Save' }))
    expect(lastChange()?.body).toEqual({
      dates: ['2026-12-19'],
      ...SETUP,
      fee: 35,
    })
  })

  it("drops a typed fee that isn't a chip when Other is closed", async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    const other = race.getByRole('button', { name: 'Other…' })
    await user.click(other)
    await user.type(race.getByLabelText('Amount ($)'), '15')
    await user.click(other)
    // Nothing lit means no fee: one that can't be seen isn't saved.
    await user.click(race.getByRole('button', { name: 'Save' }))
    expect(lastChange()?.body).toEqual({ dates: ['2026-12-19'], ...SETUP })
  })

  it('moves from a typed fee to a chip', async () => {
    const user = await openRaces({
      races: [{ date: '2026-12-19', ...RACE, fee: 15 }],
    })
    const race = await openRace(user, /December 19/)
    await user.click(race.getByRole('button', { name: '$10' }))
    expect(race.queryByLabelText('Amount ($)')).toBeNull()
    expect(race.getByRole('button', { name: 'Other…' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await user.click(race.getByRole('button', { name: 'Save' }))
    expect(lastChange()?.body).toEqual({
      dates: ['2026-12-19'],
      ...SETUP,
      fee: 10,
    })
  })

  it('names an unnamed race a local race, with its date', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    await openRace(user, /December 19/)
    expect(
      screen.getByRole('dialog', { name: 'Local race' }),
    ).toHaveAccessibleDescription('Saturday, December 19')
  })

  it('removes a race, and puts it back with Undo', async () => {
    const goldCup: Race = {
      date: '2026-12-19',
      practiceStart: '08:30',
      practiceEnd: '10:00',
      clinics: [newClinic(ClinicKind.CLINIC, '07:30', '08:30')],
      name: 'Gold Cup',
      fee: 35,
      points: RacePoints.TRIPLE,
      state: RaceState.ON,
      postponedTo: null,
      makeupFor: null,
    }
    const user = await openRaces({ races: [goldCup] })
    const race = await openRace(user, /Gold Cup/)
    await user.click(race.getByRole('button', { name: 'Remove from schedule' }))
    await sayYes(user, 'Yes, remove it')
    expect(lastChange()).toEqual({
      method: 'DELETE',
      path: '/admin/api/races/2026-12-19',
      body: undefined,
    })
    expect(
      await screen.findByText('Removed the race on Saturday, December 19.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    // The race it was opened from is gone; the focus lands somewhere useful.
    expect(screen.getByRole('button', { name: 'Add a race' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    const {
      date,
      state: _state,
      postponedTo: _to,
      makeupFor: _for,
      ...setup
    } = goldCup
    expect(lastChange()?.body).toEqual({ dates: [date], ...setup })
    expect(
      await screen.findByText('Put back the race on Saturday, December 19.'),
    ).toBeInTheDocument()
  })

  it('closes without saving', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    await user.type(race.getByLabelText(/^Race name/), 'Gold Cup')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
  })
})

describe('races: asking before cancelling or removing (user, 2026-12-15)', () => {
  it('asks before cancelling, and keeps the race if not', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    const cancel = race.getByRole('button', { name: 'Cancel the race' })
    await user.click(cancel)
    const ask = screen.getByRole('alertdialog', {
      name: 'Cancel the race on Saturday, December 19?',
    })
    expect(ask).toHaveTextContent(
      'It stays on the schedule as cancelled, and riders who get race alerts are told.',
    )
    // The safe answer is the one ready to tap.
    const keep = within(ask).getByRole('button', { name: 'Keep it' })
    expect(keep).toHaveFocus()
    await user.click(keep)
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByRole('dialog')).toBeVisible()
    expect(cancel).toHaveFocus()
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it("asks before removing, saying riders aren't told", async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    await user.click(race.getByRole('button', { name: 'Remove from schedule' }))
    const ask = screen.getByRole('alertdialog', {
      name: 'Remove the race on Saturday, December 19?',
    })
    expect(ask).toHaveTextContent(
      "It disappears as if it was never planned, and riders aren't told. To tell them, cancel it instead.",
    )
    expect(site.calls.some((c) => c.method === 'DELETE')).toBe(false)
    await user.click(
      within(ask).getByRole('button', { name: 'Yes, remove it' }),
    )
    expect(lastChange()?.method).toBe('DELETE')
  })

  it('closes only the question on Escape, leaving the race open', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    await user.click(race.getByRole('button', { name: 'Cancel the race' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByRole('dialog')).toBeVisible()
    // Also when a click on its words has left nothing focused (desktop).
    await user.click(race.getByRole('button', { name: 'Cancel the race' }))
    ;(document.activeElement as HTMLElement).blur()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByRole('dialog')).toBeVisible()
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
  })
})

describe('races: postponed or cancelled', () => {
  const stateCall = (date: string) => ({
    method: 'POST',
    path: `/admin/api/races/${date}/state`,
  })

  it('cancels a race, and puts it back with Undo', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    await user.click(race.getByRole('button', { name: 'Cancel the race' }))
    await sayYes(user, 'Yes, cancel it')
    expect(lastChange()).toEqual({
      ...stateCall('2026-12-19'),
      body: { state: RaceState.CANCELLED },
    })
    expect(
      await screen.findByText('Cancelled the race on Saturday, December 19.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    const comingUp = screen.getByRole('list', { name: 'Coming up' })
    expect(comingUp).toHaveTextContent('Cancelled')
    expect(comingUp).not.toHaveTextContent('Practice')
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(lastChange()?.body).toEqual({ state: RaceState.ON })
    expect(
      await screen.findByText('The race on Saturday, December 19 is back on.'),
    ).toBeInTheDocument()
  })

  /** The makeup race's pane, where a race is postponed (user, 2026-12-15). */
  const makeupPane = () =>
    within(screen.getByRole('dialog', { name: 'Makeup race' }))

  it('postpones a race and sets up its makeup in one go, the same fields as any race (user, 2026-12-15)', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    await user.click(race.getByRole('button', { name: 'Postpone…' }))
    const makeup = makeupPane()
    expect(
      makeup.getByText('For the race on Saturday, December 19'),
    ).toBeVisible()
    // Filled in from the race, to change what's different.
    expect(makeup.getByLabelText('Starts')).toHaveValue('09:00')
    await user.type(makeup.getByLabelText(/^New date/), '2027-01-09')
    await user.clear(makeup.getByLabelText('Starts'))
    await user.type(makeup.getByLabelText('Starts'), '1200')
    await user.clear(makeup.getByLabelText('Ends'))
    await user.type(makeup.getByLabelText('Ends'), '1330')
    await user.click(makeup.getByRole('button', { name: 'Postpone the race' }))
    // One request, so the race and its makeup change together or not at all.
    expect(lastChange()).toEqual({
      ...stateCall('2026-12-19'),
      body: {
        state: RaceState.POSTPONED,
        postponedTo: '2027-01-09',
        makeup: { ...SETUP, practiceStart: '12:00', practiceEnd: '13:30' },
      },
    })
    expect(site.races.find((r) => r.date === '2027-01-09')).toMatchObject({
      practiceStart: '12:00',
      makeupFor: '2026-12-19',
    })
    expect(
      await screen.findByText(
        'Postponed the race on Saturday, December 19 to Saturday, January 9.',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).toBeNull()
    const comingUp = screen.getByRole('list', { name: 'Coming up' })
    expect(comingUp).toHaveTextContent('Postponed to Saturday, January 9')
    // The postponed race keeps its own times.
    expect(site.races.find((r) => r.date === '2026-12-19')?.practiceStart).toBe(
      '09:00',
    )
  })

  it('postpones a race before the new date is known, then sets it', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    let race = await openRace(user, /December 19/)
    await user.click(race.getByRole('button', { name: 'Postpone…' }))
    await user.click(
      makeupPane().getByRole('button', { name: 'Postpone the race' }),
    )
    expect(lastChange()?.body).toEqual({
      state: RaceState.POSTPONED,
      postponedTo: null,
    })
    expect(
      await screen.findByText(
        "Postponed the race on Saturday, December 19. Set the new date when it's known.",
      ),
    ).toBeInTheDocument()
    race = await openRace(user, /December 19/)
    expect(sheet()).toHaveTextContent('Postponed, new date to come')
    await user.click(race.getByRole('button', { name: 'Set the new date…' }))
    await user.type(makeupPane().getByLabelText(/^New date/), '2027-01-09')
    await user.click(
      makeupPane().getByRole('button', { name: 'Set the new date' }),
    )
    expect(lastChange()?.body).toEqual({
      state: RaceState.POSTPONED,
      postponedTo: '2027-01-09',
      makeup: SETUP,
    })
  })

  it("starts a makeup's new date from the makeup's own details", async () => {
    const user = await openRaces({
      races: [
        {
          date: '2026-12-19',
          ...RACE,
          state: RaceState.POSTPONED,
          postponedTo: '2027-01-09',
        },
        {
          date: '2027-01-09',
          ...RACE,
          practiceStart: '12:00',
          practiceEnd: '13:30',
          makeupFor: '2026-12-19',
        },
      ],
    })
    // Its makeup's card says "Makeup for the race on … December 19" too.
    const race = await openRace(user, /^Saturday, December 19/)
    await user.click(race.getByRole('button', { name: 'Change the new date…' }))
    expect(makeupPane().getByLabelText(/^New date/)).toHaveValue('2027-01-09')
    expect(makeupPane().getByLabelText('Starts')).toHaveValue('12:00')
  })

  it('says plainly when the new date already has a race', async () => {
    const user = await openRaces({
      races: [
        { date: '2026-12-19', ...RACE },
        { date: '2027-01-09', ...RACE },
      ],
    })
    const race = await openRace(user, /^Saturday, December 19/)
    await user.click(race.getByRole('button', { name: 'Postpone…' }))
    await user.type(makeupPane().getByLabelText(/^New date/), '2027-01-09')
    await user.click(
      makeupPane().getByRole('button', { name: 'Postpone the race' }),
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      "There's already a race on Saturday, January 9. Pick another date for the makeup.",
    )
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('says the makeup is taken off when the new date is cleared', async () => {
    const user = await openRaces({
      races: [
        {
          date: '2026-12-19',
          ...RACE,
          state: RaceState.POSTPONED,
          postponedTo: '2027-01-09',
        },
        { date: '2027-01-09', ...RACE, makeupFor: '2026-12-19' },
      ],
    })
    const race = await openRace(user, /^Saturday, December 19/)
    await user.click(race.getByRole('button', { name: 'Change the new date…' }))
    await user.clear(makeupPane().getByLabelText(/^New date/))
    await user.click(
      makeupPane().getByRole('button', { name: 'Set the new date' }),
    )
    expect(
      await screen.findByText(
        'Postponed the race on Saturday, December 19, with no new date yet. The makeup race on Saturday, January 9 is taken off.',
      ),
    ).toBeInTheDocument()
  })

  it('offers new dates only after the race', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    await user.click(race.getByRole('button', { name: 'Postpone…' }))
    expect(makeupPane().getByLabelText(/^New date/)).toHaveAttribute(
      'min',
      '2026-12-20',
    )
  })

  it("won't postpone to a date that's past", async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    await user.click(race.getByRole('button', { name: 'Postpone…' }))
    await user.type(makeupPane().getByLabelText(/^New date/), '2026-12-10')
    await user.click(
      makeupPane().getByRole('button', { name: 'Postpone the race' }),
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Postpone a race to a later date, after today.',
    )
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('cancels a postponed race', async () => {
    const user = await openRaces({
      races: [{ date: '2026-12-19', ...RACE, state: RaceState.POSTPONED }],
    })
    const race = await openRace(user, /December 19/)
    await user.click(race.getByRole('button', { name: 'Cancel the race' }))
    await sayYes(user, 'Yes, cancel it')
    expect(lastChange()?.body).toEqual({ state: RaceState.CANCELLED })
  })

  it('backs out of postponing', async () => {
    const user = await openRaces({ races: [{ date: '2026-12-19', ...RACE }] })
    const race = await openRace(user, /December 19/)
    await user.click(race.getByRole('button', { name: 'Postpone…' }))
    await user.click(makeupPane().getByRole('button', { name: "Don't save" }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('says the makeup race goes when a postponed race is back on', async () => {
    const user = await openRaces({
      races: [
        {
          date: '2026-12-19',
          ...RACE,
          state: RaceState.POSTPONED,
          postponedTo: '2027-01-09',
        },
      ],
    })
    const race = await openRace(user, /December 19/)
    await user.click(race.getByRole('button', { name: "It's back on" }))
    expect(
      await screen.findByText(
        'The race on Saturday, December 19 is back on. The makeup race on Saturday, January 9 is taken off.',
      ),
    ).toBeInTheDocument()
  })

  it('puts back a removed race as it was, off or not', async () => {
    const user = await openRaces({
      races: [{ date: '2026-12-19', ...RACE, state: RaceState.CANCELLED }],
    })
    const race = await openRace(user, /December 19/)
    await user.click(race.getByRole('button', { name: 'Remove from schedule' }))
    await sayYes(user, 'Yes, remove it')
    await screen.findByText('Removed the race on Saturday, December 19.')
    await user.click(screen.getByRole('button', { name: 'Undo' }))
    expect(
      await screen.findByText('Put back the race on Saturday, December 19.'),
    ).toBeInTheDocument()
    expect(changes().slice(-2)).toEqual([
      {
        method: 'POST',
        path: '/admin/api/races',
        body: { dates: ['2026-12-19'], ...SETUP },
      },
      {
        ...stateCall('2026-12-19'),
        body: { state: RaceState.CANCELLED },
      },
    ])
    expect(screen.getByRole('list', { name: 'Coming up' })).toHaveTextContent(
      'Cancelled',
    )
  })

  it("puts a race that's off back on", async () => {
    const user = await openRaces({
      races: [{ date: '2026-12-19', ...RACE, state: RaceState.CANCELLED }],
    })
    const race = await openRace(user, /December 19/)
    expect(sheet()).toHaveTextContent('Cancelled')
    expect(race.queryByRole('button', { name: 'Cancel the race' })).toBeNull()
    await user.click(race.getByRole('button', { name: "It's back on" }))
    expect(lastChange()).toEqual({
      ...stateCall('2026-12-19'),
      body: { state: RaceState.ON },
    })
    expect(
      await screen.findByText('The race on Saturday, December 19 is back on.'),
    ).toBeInTheDocument()
  })

  it('skips races that are off for the next race post', async () => {
    const races = [
      { date: '2026-12-19', ...RACE, state: RaceState.CANCELLED },
      { date: '2026-12-26', ...RACE },
    ]
    await open({ races }, Path.ADMIN_POSTS)
    expect(
      (screen.getByLabelText('Post about the next race') as HTMLTextAreaElement)
        .value,
    ).toContain('Saturday, December 26!')
  })
})

describe('staying in step', () => {
  it("doesn't let a reload that started before a change undo it on screen", async () => {
    const user = await open({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-10T14:00:00Z' },
    })
    let release = () => {}
    site.holdTrack = new Promise((resolve) => (release = resolve))
    // The phone wakes up: a reload starts, seeing the track open.
    Object.defineProperty(document, 'visibilityState', {
      value: 'visible',
      configurable: true,
    })
    document.dispatchEvent(new Event('visibilitychange'))
    const wet = screen.getByRole('button', { name: 'Closed: wet' })
    site.holdTrack = null
    await user.click(wet)
    await sayYes(user, 'Yes, change it')
    await waitFor(() => expect(wet).toHaveAttribute('aria-pressed', 'true'))
    release()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(wet).toHaveAttribute('aria-pressed', 'true')
  })

  it('offers to reload when the sign-in has run out', async () => {
    window.history.pushState(null, '', Path.ADMIN)
    site = fakeSite()
    site.failNext.set('/admin/api/me', 'Sign in to the admin page first.')
    render(<AdminPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sign in to the admin page first.',
    )
    expect(
      screen.getByRole('button', { name: 'Reload the page' }),
    ).toBeInTheDocument()
  })

  it('offers to reload when a change fails on the way to the site', async () => {
    const user = await open()
    site.failNext.set('/admin/api/status', 'Sign in to the admin page first.')
    await pickStatus(user, 'Open')
    expect(
      await screen.findByRole('button', { name: 'Reload the page' }),
    ).toBeInTheDocument()
  })
})

describe('posts for Facebook', () => {
  it('writes the current status and the next race, ready to copy', async () => {
    const writeText = vi.fn(async () => {})
    const user = await open(
      {
        status: {
          status: TrackStatus.CLOSED_WET,
          changedAt: '2026-12-11T13:00:00Z',
        },
        races: [{ date: '2026-12-19', ...RACE }],
      },
      Path.ADMIN_POSTS,
    )
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    const statusPost = screen.getByLabelText('Post about the track status')
    expect(statusPost).toHaveValue(
      `The Oak Mountain BMX track is closed: the track is wet. Check back for updates.\n\nTrack status: ${location.origin}`,
    )
    expect(
      (screen.getByLabelText('Post about the next race') as HTMLTextAreaElement)
        .value,
    ).toContain('Next race at Oak Mountain BMX: Saturday, December 19!')
    await user.click(
      screen.getByRole('button', { name: 'Copy the status post' }),
    )
    expect(writeText).toHaveBeenCalledWith(
      (statusPost as HTMLTextAreaElement).value,
    )
    expect(
      await screen.findByText('Copied. Paste it into Facebook.'),
    ).toBeInTheDocument()
  })

  it("announces the race after today's in the next-race post", async () => {
    await open(
      {
        races: [
          { date: '2026-12-11', ...RACE },
          { date: '2026-12-19', ...RACE },
        ],
      },
      Path.ADMIN_POSTS,
    )
    expect(
      (screen.getByLabelText('Post about the next race') as HTMLTextAreaElement)
        .value,
    ).toContain('Saturday, December 19!')
  })
})

describe('the weather check (D32)', () => {
  const card = () => screen.getByRole('region', { name: 'Track forecast' })
  const inCard = () => within(card())
  const statusArea = () =>
    within(screen.getByRole('region', { name: 'Track status' }))
  const TODAY = '2026-12-11'
  const chances: DayChance[] = [
    {
      date: TODAY,
      chance: OpenChance.LIKELY_CLOSED,
      why: '1.5 in of rain by Thu, Dec 10.',
      cause: ChanceCause.WET,
      brief: 'wet from 1.5 in of rain',
    },
    {
      date: '2026-12-12',
      chance: OpenChance.UNSURE,
      why: 'A 40% chance of rain is forecast.',
      cause: ChanceCause.RAIN,
      brief: 'a 40% chance of rain',
    },
    {
      date: '2026-12-13',
      chance: OpenChance.LIKELY_OPEN,
      why: 'Dry.',
      cause: ChanceCause.DRY,
      brief: 'likely open',
    },
  ]

  it("gives today's weather under the status, and tomorrow's in the card (user, 2026-12-13)", async () => {
    await open({
      weatherCheck: { chances, rainDays: [], question: null, answer: null },
    })
    expect(
      await statusArea().findByText(
        'Weather today: likely closed. 1.5 in of rain by Thu, Dec 10.',
      ),
    ).toBeVisible()
    expect(
      await inCard().findByText('Tomorrow: could go either way'),
    ).toBeVisible()
    expect(inCard().queryByText(/^Today:/)).toBeNull()
  })

  /**
   * The Next 7 days as riders see them (user, 2026-12-20): a row of day
   * tiles; a tile opens the day's why, with its choices at the bottom.
   */
  const row = () => within(inCard().getByRole('list', { name: 'Next 7 days' }))
  const tile = (day: string) =>
    row().getByRole('button', { name: new RegExp(`^${day}: `) })
  const paneOf = (day: string) =>
    within(inCard().getByRole('region', { name: new RegExp(`^${day}: `) }))
  const openDay = async (
    user: ReturnType<typeof userEvent.setup>,
    day: string,
  ) => {
    await user.click(tile(day))
    return paneOf(day)
  }
  const choice = (pane: ReturnType<typeof within>, name: string) =>
    within(pane.getByRole('group', { name: 'Forecast riders see' })).getByRole(
      'radio',
      { name },
    )
  const rainDay = {
    rain: 0,
    high: 60,
    chance: 0,
    nightRain: 0,
    sunHours: 6,
    windMph: 8,
    evaporation: null,
  }
  const rainDays = [
    { ...rainDay, date: TODAY },
    {
      ...rainDay,
      date: '2026-12-12',
      rain: 0.304,
      chance: 40,
      high: 58.4,
      nightRain: 0.1,
      sunHours: 3.2,
      windMph: 11.6,
    },
    { ...rainDay, date: '2026-12-13', chance: 5, sunHours: null },
  ]

  it('lays the next 7 days out in one row, as riders see them, a day you set marked (user, 2026-12-20)', async () => {
    const user = await open({
      weatherCheck: { chances, rainDays, question: null, answer: null },
      planned: [{ date: '2026-12-15', forecast: PlannedForecast.WORK }],
    })
    // That these change the forecast, never the status, is one tap away
    // (user, 2026-12-20).
    const lead = await inCard().findByText(
      "These change only the forecast riders see on the front page, never the track's status.",
    )
    expect(lead).not.toBeVisible()
    await user.click(inCard().getByText('About this'))
    expect(lead).toBeVisible()
    await waitFor(() =>
      expect(tile('Tuesday, December 15')).toHaveAccessibleName(
        'Tuesday, December 15: Closed for track work, set by you',
      ),
    )
    // Today is the real status: the days start tomorrow.
    expect(
      row()
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toHaveLength(7)
    expect(row().getAllByRole('button')[0]).toBe(tile('Saturday, December 12'))
    // A day left to the weather says the weather's guess, unmarked.
    expect(tile('Saturday, December 12')).toHaveAccessibleName(
      'Saturday, December 12: Could go either way',
    )
    expect(tile('Monday, December 14')).toHaveAccessibleName(
      'Monday, December 14: No forecast yet',
    )
    expect(
      row()
        .getAllByRole('button')
        .filter((b) => b.querySelector('.outlook__set')),
    ).toEqual([tile('Tuesday, December 15')])
    // No day open until one is tapped.
    expect(inCard().queryByRole('region', { name: /^Saturday/ })).toBeNull()
  })

  it('opens a day for why the weather says what it does, from the weather it read (user, 2026-12-20)', async () => {
    const user = await open({
      weatherCheck: { chances, rainDays, question: null, answer: null },
    })
    await inCard().findByRole('list', { name: 'Next 7 days' })
    const saturday = await openDay(user, 'Saturday, December 12')
    expect(tile('Saturday, December 12')).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(
      saturday.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual([
      'Chance of rain: 40%',
      'Rain, 7 PM the night before to 7 PM: about 0.3 in',
      'Of that, overnight: about 0.1 in',
      'High: 58°F',
      // Sun and wind change how much rain closes the track.
      'Sun: about 3 h',
      'Top wind: 12 mph',
    ])
    expect(
      saturday.getByText('A 40% chance of rain is forecast.'),
    ).toBeVisible()
    expect(choice(saturday, 'Weather says maybe')).toBeChecked()
    // One day open at a time; what the weather doesn't give isn't said.
    const sunday = await openDay(user, 'Sunday, December 13')
    expect(inCard().queryByRole('region', { name: /^Saturday/ })).toBeNull()
    expect(
      sunday.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual([
      'Chance of rain: 5%',
      'Rain, 7 PM the night before to 7 PM: none forecast',
      'High: 60°F',
      'Top wind: 8 mph',
    ])
    // Tapped again, it closes.
    await user.click(tile('Sunday, December 13'))
    expect(inCard().queryByRole('region', { name: /^Sunday/ })).toBeNull()
  })

  it('sets a day from its pane, or puts it back to the weather, and the row shows it (user, 2026-12-13)', async () => {
    const user = await open({
      weatherCheck: { chances, rainDays, question: null, answer: null },
      planned: [{ date: '2026-12-15', forecast: PlannedForecast.WORK }],
    })
    await waitFor(() =>
      expect(tile('Tuesday, December 15')).toHaveAccessibleName(/set by you$/),
    )
    const sunday = await openDay(user, 'Sunday, December 13')
    await user.click(choice(sunday, 'Work'))
    await waitFor(() =>
      expect(
        [...site.planned].sort((a, b) => a.date.localeCompare(b.date)),
      ).toEqual([
        { date: '2026-12-13', forecast: PlannedForecast.WORK },
        { date: '2026-12-15', forecast: PlannedForecast.WORK },
      ]),
    )
    // The row says it's yours, not the weather's, and so does the pane.
    expect(tile('Sunday, December 13')).toHaveAccessibleName(
      'Sunday, December 13: Closed for track work, set by you',
    )
    const set = paneOf('Sunday, December 13')
    expect(
      set.getByText('You set this day: closed for track work.'),
    ).toBeVisible()
    expect(set.getByText('The weather alone says: likely open.')).toBeVisible()
    expect(choice(set, 'Work')).toBeChecked()

    const tuesday = await openDay(user, 'Tuesday, December 15')
    await user.click(choice(tuesday, 'Weather no guess yet'))
    await waitFor(() =>
      expect(tile('Tuesday, December 15')).toHaveAccessibleName(
        'Tuesday, December 15: No forecast yet',
      ),
    )
    expect(
      site.calls.filter((c) => c.path === OutlookPath.ADMIN).map((c) => c.body),
    ).toEqual([
      { date: '2026-12-13', forecast: PlannedForecast.WORK },
      { date: '2026-12-15', forecast: null },
    ])
  })

  it("puts a day back, and says so, when it can't be saved", async () => {
    const user = await open({
      weatherCheck: { chances, rainDays, question: null, answer: null },
      planned: [{ date: '2026-12-15', forecast: PlannedForecast.WORK }],
    })
    await waitFor(() =>
      expect(tile('Tuesday, December 15')).toHaveAccessibleName(/set by you$/),
    )
    const tuesday = await openDay(user, 'Tuesday, December 15')
    site.failNext.set(OutlookPath.ADMIN, 'Something went wrong.')
    await user.click(choice(tuesday, 'Wet'))
    expect(await screen.findByText('Something went wrong.')).toBeVisible()
    expect(choice(paneOf('Tuesday, December 15'), 'Work')).toBeChecked()
    expect(tile('Tuesday, December 15')).toHaveAccessibleName(
      'Tuesday, December 15: Closed for track work, set by you',
    )
  })

  it.each([
    ['the weather check fails to load', { failWeatherCheck: true }],
    [
      'the server reads no weather',
      {
        weatherCheck: {
          chances: [],
          rainDays: [],
          question: null,
          answer: null,
        },
      },
    ],
  ])(
    "says the weather wasn't read, not that there's no forecast, when %s",
    async (_, given) => {
      const user = await open(given)
      await inCard().findByRole('list', { name: 'Next 7 days' })
      const saturday = await openDay(user, 'Saturday, December 12')
      expect(choice(saturday, 'Weather not read')).toBeChecked()
      expect(
        inCard().getByText(
          "The weather can't be read here just now, so its guesses aren't shown. Riders' phones read it themselves, so they still see them.",
        ),
      ).toBeVisible()
      expect(inCard().queryByRole('radio', { name: /no guess yet/ })).toBeNull()
    },
  )

  it("points to the status buttons when today looks wet but it isn't closed for wet", async () => {
    const user = await open({
      status: { status: TrackStatus.OPEN, changedAt: NOW.toISOString() },
      weatherCheck: {
        chances,
        rainDays: [],
        question: WeatherQuestion.CLOSE,
        answer: null,
      },
    })
    expect(
      await statusArea().findByText(
        "The weather says today is likely wet, but the track isn't closed for wet.",
      ),
    ).toBeVisible()
    expect(
      statusArea().getByText('1.5 in of rain by Thu, Dec 10.'),
    ).toBeVisible()
    expect(
      statusArea().getByText('To close it, tap Closed: wet above.'),
    ).toBeVisible()
    // One place sets the status: the card has no buttons of its own for it.
    expect(inCard().queryByRole('button', { name: /close/i })).toBeNull()
    await pickStatus(user, 'Closed: wet')
    await waitFor(() =>
      expect(site.status?.status).toBe(TrackStatus.CLOSED_WET),
    )
    expect(
      statusArea().queryByText(
        "The weather says today is likely wet, but the track isn't closed for wet.",
      ),
    ).toBeNull()
    expect(screen.getByText('Tell riders?')).toBeVisible()
  })

  it('takes "leave it as it is" for an answer, changing nothing', async () => {
    const user = await open({
      status: { status: TrackStatus.OPEN, changedAt: NOW.toISOString() },
      weatherCheck: {
        chances,
        rainDays: [],
        question: WeatherQuestion.CLOSE,
        answer: null,
      },
    })
    await user.click(
      await statusArea().findByRole('button', {
        name: 'Leave it as it is today',
      }),
    )
    expect(await statusArea().findByText('Left as it is today.')).toBeVisible()
    expect(site.calls).toContainEqual({
      method: 'POST',
      path: WEATHER_CHECK_PATH,
      body: { answer: WeatherAnswer.FINE },
    })
    expect(site.status?.status).toBe(TrackStatus.OPEN)
    expect(
      statusArea().queryByRole('button', { name: 'Leave it as it is today' }),
    ).toBeNull()
  })

  it("says so, and keeps asking, when the answer can't be saved", async () => {
    const user = await open({
      status: { status: TrackStatus.OPEN, changedAt: NOW.toISOString() },
      weatherCheck: {
        chances,
        rainDays: [],
        question: WeatherQuestion.CLOSE,
        answer: null,
      },
    })
    // Loaded first: the load and the answer share a path, and the failure
    // is for the answer.
    const leave = await statusArea().findByRole('button', {
      name: 'Leave it as it is today',
    })
    site.failNext.set(WEATHER_CHECK_PATH, 'Something went wrong.')
    await user.click(leave)
    expect(await screen.findByText(/Something went wrong/)).toBeVisible()
    expect(statusArea().queryByText('Left as it is today.')).toBeNull()
    expect(
      statusArea().getByRole('button', { name: 'Leave it as it is today' }),
    ).toBeVisible()
  })

  it('points to Open when it looks dry but is closed for wet', async () => {
    const user = await open({
      status: { status: TrackStatus.CLOSED_WET, changedAt: NOW.toISOString() },
      weatherCheck: {
        chances: [{ ...chances[2], date: TODAY }],
        rainDays: [],
        question: WeatherQuestion.REOPEN,
        answer: null,
      },
    })
    expect(
      await statusArea().findByText(
        'The weather says today is likely dry, but the track is closed for wet.',
      ),
    ).toBeVisible()
    expect(
      statusArea().getByText('To reopen it, tap Open above.'),
    ).toBeVisible()
    expect(
      statusArea().getByRole('button', { name: 'Keep it closed today' }),
    ).toBeVisible()
    await pickStatus(user, 'Open')
    await waitFor(() => expect(site.status?.status).toBe(TrackStatus.OPEN))
    expect(
      statusArea().queryByRole('button', { name: 'Keep it closed today' }),
    ).toBeNull()
  })

  it('names the days by their dates, not their places', async () => {
    await open({
      weatherCheck: {
        chances: chances.slice(1),
        rainDays: [],
        question: null,
        answer: null,
      },
    })
    expect(
      await inCard().findByText('Tomorrow: could go either way'),
    ).toBeVisible()
    expect(statusArea().queryByText(/^Weather today/)).toBeNull()
  })

  it("says so when the weather can't be had", async () => {
    await open({
      weatherCheck: { chances: [], rainDays: [], question: null, answer: null },
    })
    expect(
      await inCard().findByText("The weather can't be had just now."),
    ).toBeVisible()
  })

  it("says so when it can't be loaded", async () => {
    await open({ failWeatherCheck: true })
    expect(
      await inCard().findByText("Couldn't load the track forecast."),
    ).toBeVisible()
  })

  it('leaves alerts to the bell (user, 2026-12-15)', async () => {
    fakePush({ permission: 'granted' })
    await open()
    await inCard().findByText(/^From the rain/)
    expect(inCard().queryByRole('button', { name: /alerts/i })).toBeNull()
    expect(inCard().queryByText(/alerts are/i)).toBeNull()
  })
})

describe("the admin page's bell (user, 2026-12-15)", () => {
  const pane = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: /^Alerts/ }))
    return within(screen.getByRole('dialog', { name: 'Admin alerts' }))
  }
  const box = (alerts: ReturnType<typeof within>, name: string) =>
    alerts.getByRole('checkbox', { name })
  const WEATHER =
    'The weather may change the track (6 AM, and noon for tomorrow)'
  const FEEDBACK = 'Someone sends feedback'
  const CAMERAS = 'Blink needs signing in again, for the track photos'
  const MOTO_LIMITS = "Moto nears today's limit, the site's or one person's"
  const NO_LEAD = 'A race in the next 4 days has no race lead'
  const DROP_OUTS = 'Someone drops out of my race in the last week'

  it("gives a race lead a bell with their races' one choice (user, 2026-12-31)", async () => {
    fakePush({ permission: 'granted' })
    window.history.pushState(null, '', Path.ADMIN)
    site = fakeSite({
      me: {
        email: 'chris@example.com',
        role: StaffRole.LEAD,
        name: 'Chris T.',
      },
    })
    render(<AdminPage />)
    const user = userEvent.setup()
    const alerts = await pane(user)
    expect(
      alerts
        .getAllByRole('checkbox')
        .map((b) => b.closest('label')!.textContent),
    ).toEqual([DROP_OUTS])
    await user.click(alerts.getByRole('button', { name: 'Turn on alerts' }))
    expect(
      await alerts.findByText('Alerts are on for this phone.'),
    ).toBeVisible()
    expect(site.adminAlerts.get(FAKE_ENDPOINT)).toEqual([
      AdminAlertTopic.DROP_OUTS,
    ])
  })

  it("adds their races' drop-outs once an admin has a name on People", async () => {
    fakePush({ permission: 'granted' })
    const user = await open(
      {
        me: {
          email: 'anne@example.com',
          role: StaffRole.ADMIN,
          name: 'Anne B.',
        },
      },
      Path.ADMIN,
      { signedInAs: 'anne@example.com' },
    )
    const alerts = await pane(user)
    expect(
      alerts
        .getAllByRole('checkbox')
        .map((b) => b.closest('label')!.textContent),
    ).toEqual([WEATHER, FEEDBACK, CAMERAS, MOTO_LIMITS, NO_LEAD, DROP_OUTS])
  })

  it('picks the kinds of admin alerts, like the riders’ bell', async () => {
    fakePush({ permission: 'granted' })
    const user = await open()
    let alerts = await pane(user)
    expect(alerts.getByText('Alerts are off for this phone.')).toBeVisible()
    expect(
      alerts
        .getAllByRole('checkbox')
        .map((b) => b.closest('label')!.textContent),
    ).toEqual([WEATHER, FEEDBACK, CAMERAS, MOTO_LIMITS, NO_LEAD])
    expect(box(alerts, WEATHER)).toBeChecked()
    expect(box(alerts, FEEDBACK)).toBeChecked()
    expect(box(alerts, CAMERAS)).toBeChecked()
    expect(box(alerts, MOTO_LIMITS)).toBeChecked()
    expect(box(alerts, NO_LEAD)).toBeChecked()
    await user.click(box(alerts, FEEDBACK))
    await user.click(box(alerts, CAMERAS))
    await user.click(box(alerts, MOTO_LIMITS))
    await user.click(box(alerts, NO_LEAD))
    await user.click(alerts.getByRole('button', { name: 'Turn on alerts' }))
    expect(
      await alerts.findByText('Alerts are on for this phone.'),
    ).toBeVisible()
    expect(site.adminAlerts.get(FAKE_ENDPOINT)).toEqual([
      AdminAlertTopic.WEATHER,
    ])
    expect(
      screen.getByRole('button', { name: 'Alerts, on' }),
    ).toBeInTheDocument()
    // No rider's topics here: the riders' bell keeps those.
    expect(site.alerts.get(FAKE_ENDPOINT)).toBeUndefined()

    await user.click(box(alerts, FEEDBACK))
    await user.click(alerts.getByRole('button', { name: 'Save changes' }))
    expect(await alerts.findByText('Saved.')).toBeVisible()
    expect(site.adminAlerts.get(FAKE_ENDPOINT)).toEqual([
      AdminAlertTopic.WEATHER,
      AdminAlertTopic.FEEDBACK,
    ])

    await user.click(alerts.getByRole('button', { name: 'Turn off alerts' }))
    expect(
      await alerts.findByText('Alerts are off for this phone.'),
    ).toBeVisible()
    expect(site.adminAlerts.get(FAKE_ENDPOINT) ?? []).toEqual([])

    // Opened again, it starts from what this phone has.
    await user.click(box(alerts, WEATHER))
    await user.click(alerts.getByRole('button', { name: 'Turn on alerts' }))
    await alerts.findByText('Alerts are on for this phone.')
    await user.keyboard('{Escape}')
    alerts = await pane(user)
    expect(box(alerts, WEATHER)).not.toBeChecked()
    expect(box(alerts, FEEDBACK)).toBeChecked()
  })

  it('tells an iPhone to add the admin page to the Home Screen first', async () => {
    fakePush({ userAgent: IPHONE })
    const user = await open()
    const alerts = await pane(user)
    // The admin app by its own name (D30), in the one row (user, 2027-01-01).
    expect(
      alerts.getByText(AlertsWords.thenOpen(ADMIN_APP.title)),
    ).toBeVisible()
    expect(alerts.getByText(AlertsWords.GET_APP)).toBeVisible()
    expect(alerts.queryByRole('button', { name: 'Turn on alerts' })).toBeNull()
  })

  it("doesn't call out to the admin like the riders' bell does", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      fakePush({ permission: 'granted' })
      await open()
      const bell = await screen.findByRole('button', { name: /^Alerts/ })
      expect(bell).not.toHaveClass('bell--calling')
      // No bubble asking either, however long the page is open.
      await vi.advanceTimersByTimeAsync(ALERTS_FIRST_MS + 1000)
      expect(screen.queryByText(AlertsWords.HI)).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('the note on today (user, 2026-12-14)', () => {
  // Moto asks, its own little picture first (user, 2026-12-15).
  const note = { name: 'Moto wants to know' }

  it("is on the Forecast tab, where it belongs, not Today's", async () => {
    await open()
    expect(screen.queryByRole('region', note)).toBeNull()
    cleanup()
    await open({}, Path.ADMIN_FORECAST)
    expect(await screen.findByRole('region', note)).toBeInTheDocument()
  })

  it('is headed by Moto asking, with Moto before the words', async () => {
    await open({}, Path.ADMIN_FORECAST)
    const card = await screen.findByRole('region', note)
    const heading = within(card).getByRole('heading', note)
    const moto = heading.querySelector('svg.moto-bot')!
    expect(moto).not.toBeNull()
    expect(moto.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(heading.firstElementChild).toBe(moto.closest('.moto-badge'))
    expect(
      within(card).getByLabelText("What's the track really like?"),
    ).toBeInTheDocument()
  })
})

describe('forecast accuracy (user, 2026-12-13)', () => {
  const openForecast = (start: Partial<FakeSite> = {}) =>
    open(start, Path.ADMIN_FORECAST)
  const panel = () =>
    within(screen.getByRole('region', { name: 'Forecast accuracy' }))
  const cells = (table: HTMLElement) =>
    within(table)
      .getAllByRole('row')
      .map((row) =>
        [...row.querySelectorAll('th, td')].map((cell) => cell.textContent),
      )
  // Today is Friday, December 11.
  const days: GradedDay[] = [
    {
      date: '2026-01-15',
      dayBefore: OutlookKind.OPEN,
      morning: null,
      happened: Happened.OPEN,
    },
    {
      date: '2026-12-01',
      dayBefore: OutlookKind.OPEN,
      morning: OutlookKind.WET,
      happened: Happened.WET,
    },
    {
      date: '2026-12-08',
      dayBefore: OutlookKind.WET,
      morning: OutlookKind.UNSURE,
      happened: Happened.OPEN,
    },
    {
      date: '2026-12-09',
      dayBefore: OutlookKind.WORK,
      morning: OutlookKind.OPEN,
      // Closed for work: shown, never graded (user, 2026-12-15).
      happened: Happened.WORK,
    },
    {
      date: '2026-12-10',
      dayBefore: OutlookKind.OPEN,
      morning: OutlookKind.OPEN,
      happened: Happened.OPEN,
    },
  ]

  it('folds to how the day before did this month, and opens to the rest (user, 2026-12-20)', async () => {
    const user = await open({ accuracy: { days } }, Path.ADMIN_FORECAST, {
      folded: true,
    })
    const region = await screen.findByRole('region', {
      name: 'Forecast accuracy',
    })
    const head = within(region.querySelector('summary')!)
    expect(
      await head.findByText('The day before: 1 of 3 right in the last 30 days'),
    ).toBeVisible()
    expect(region.querySelector('details')!.open).toBe(false)
    await user.click(head.getByRole('heading', { name: 'Forecast accuracy' }))
    expect(
      panel().getByRole('table', { name: 'How often it was right' }),
    ).toBeVisible()
    // Improve the forecast is the tab's main action: open from the start.
    expect(
      screen.getByRole('button', { name: 'Suggest changes' }),
    ).toBeVisible()
  })

  it('gives the share right for the week, the 30 days and the year, for each forecast', async () => {
    await openForecast({ accuracy: { days } })
    const table = await panel().findByRole('table', {
      name: 'How often it was right',
    })
    expect(cells(table)).toEqual([
      ['', 'The day before', 'That morning'],
      ['Last 7 days', '50%1 of 2 right', '100%1 of 1 right'],
      ['Last 30 days', '33%1 of 3 right', '100%2 of 2 right'],
      ['Last year', '50%2 of 4 right', '100%2 of 2 right'],
    ])
    expect(
      panel()
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'The day before: 1 said likely open but it closed for rain, and 1 said likely closed but it stayed open.',
      'That morning: 0 said likely open but it closed for rain, and 0 said likely closed but it stayed open.',
    ])
  })

  it('lists the last 30 days, newest first, each forecast marked right or wrong', async () => {
    await openForecast({ accuracy: { days } })
    const table = await panel().findByRole('table', {
      name: 'The last 30 days',
    })
    expect(cells(table)).toEqual([
      ['Day', 'The day before', 'That morning', 'What happened'],
      ['Thu, Dec 10', 'Open ✓ (right)', 'Open ✓ (right)', 'Open'],
      ['Wed, Dec 9', 'Closed (work)', 'Open', 'Closed (work)'],
      ['Tue, Dec 8', 'Closed (wet) ✗ (wrong)', 'Maybe', 'Open'],
      [
        'Tue, Dec 1',
        'Open ✗ (wrong)',
        'Closed (wet) ✓ (right)',
        'Closed (wet)',
      ],
    ])
  })

  it('says when there are no days to check yet', async () => {
    await openForecast()
    expect(
      await panel().findByText(
        'No days to check yet. Each day is checked once it has passed.',
      ),
    ).toBeVisible()
    expect(panel().queryByRole('table')).not.toBeInTheDocument()
  })

  it("says so when it can't be loaded", async () => {
    await openForecast({ failAccuracy: true })
    expect(
      await panel().findByText("Couldn't load the forecast's accuracy."),
    ).toBeVisible()
  })
})

describe("Moto's questions (user, 2026-12-13)", () => {
  const today = () => trackDate(new Date())
  const openQuestions = (start: Partial<FakeSite> = {}) =>
    open(start, Path.ADMIN_QUESTIONS)
  const panel = () =>
    within(screen.getByRole('region', { name: "Moto's questions" }))

  it('counts them for today, the week and the 30 days', async () => {
    await openQuestions({
      questionLog: {
        days: [
          { date: today(), asked: 2 },
          { date: addDays(today(), -6), asked: 3 },
          { date: addDays(today(), -7), asked: 5 },
        ],
        questions: [],
      },
    })
    await panel().findByText('No questions in the last 30 days.')
    expect(
      totalsIn(screen.getByRole('region', { name: "Moto's questions" })),
    ).toEqual([
      ['Today', '2'],
      ['Last 7 days', '5'],
      ['Last 30 days', '10'],
    ])
  })

  it('shows each question, newest first, with what Moto said', async () => {
    await openQuestions({
      questionLog: {
        days: [{ date: today(), asked: 2 }],
        questions: [
          {
            askedAt: '2026-12-19T15:00Z',
            question: 'Which nationals are near?',
            answer: 'Two:\n- Cajun\n- Carolina',
          },
          {
            askedAt: '2026-12-19T14:00Z',
            question: 'Is it open?',
            answer: null,
          },
        ],
      },
    })
    const asked = await panel().findAllByRole('article')
    expect(
      asked.map((a) => within(a).getByRole('heading').textContent),
    ).toEqual(['Which nationals are near?', 'Is it open?'])
    expect(
      within(asked[0]).getByText('Sat, Dec 19, 2026, 9:00 am'),
    ).toBeVisible()
    expect(
      within(asked[0])
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Cajun', 'Carolina'])
    expect(
      within(asked[1]).getByText("Moto couldn't answer this one."),
    ).toBeVisible()
  })

  it('shows who used Moto today, and the signs of a script (user, 2026-12-15)', async () => {
    const quick = Array.from({ length: 8 }, (_, i) => ({
      askedAt: `2026-12-19T15:0${i}Z`,
      question: `Spam ${i}`,
      answer: null,
    }))
    const user = await openQuestions({
      motoUse: {
        limits: USUAL_LIMITS,
        usual: USUAL_LIMITS,
        most: MOST_LIMITS,
        siteAsks: 23,
        people: [
          {
            label: 'Person 1',
            asks: 20,
            questions: quick,
            visits: 0,
            notFromSite: 8,
          },
          {
            label: 'Person 2',
            asks: 3,
            questions: [
              {
                askedAt: '2026-12-19T15:00Z',
                question: 'When is the next race?',
                answer: 'Saturday.',
              },
              {
                askedAt: '2026-12-19T20:30Z',
                question: 'Is the track open?',
                answer: 'Yes.',
              },
            ],
            visits: 2,
            notFromSite: 0,
          },
        ],
      },
    })
    const today = within(
      await screen.findByRole('region', { name: 'Moto today' }),
    )
    expect(await today.findByText('23 of 300 answers today')).toBeVisible()
    const [first, second] = today.getAllByRole('group')
    expect(first).toHaveTextContent('Person 1')
    expect(first).toHaveTextContent('20 of 20')
    expect(first).toHaveTextContent('Asks faster than a person types')
    expect(first).toHaveTextContent(
      'No site visits today from that phone and network',
    )
    expect(first).toHaveTextContent(
      'Sent without the site header a browser adds',
    )
    expect(second).toHaveTextContent('Looks like a rider')
    expect(second).not.toHaveTextContent('faster')
    // Opened: their day, then what they asked.
    await user.click(within(second).getByText('Person 2'))
    expect(second).toHaveTextContent('9:00 am to 2:30 pm')
    expect(second).toHaveTextContent('At most 1 in any 10 minutes')
    expect(second).toHaveTextContent('Opened the site 2 times')
    expect(within(second).getByText('Is the track open?')).toBeVisible()
  })

  it("says when a person's questions were counted but not kept", async () => {
    const user = await openQuestions({
      motoUse: {
        limits: USUAL_LIMITS,
        usual: USUAL_LIMITS,
        most: MOST_LIMITS,
        siteAsks: 2,
        people: [
          {
            label: 'Person 1',
            asks: 2,
            questions: [],
            visits: 1,
            notFromSite: 0,
          },
        ],
      },
    })
    // The person's own fold, not the page's others (errors, Teach Moto).
    const person = (await screen.findByText('Person 1')).closest('details')!
    await user.click(within(person).getByText('Person 1'))
    expect(person).toHaveTextContent("Their questions weren't kept.")
    expect(person).not.toHaveTextContent('At most')
  })

  it('says when nobody has asked Moto today', async () => {
    await openQuestions()
    expect(
      await screen.findByText('Nobody has asked Moto today.'),
    ).toBeVisible()
  })

  // Raised for today only, back at midnight (user, 2026-12-20).
  it("raises today's limits, saying they're back to the usual at midnight", async () => {
    const user = await openQuestions()
    await user.click(
      await screen.findByRole('button', { name: MotoTodayWords.RAISE }),
    )
    const site = screen.getByLabelText(MotoTodayWords.SITE_LIMIT)
    const each = screen.getByLabelText(MotoTodayWords.EACH_LIMIT)
    expect(site).toHaveValue('300')
    await user.clear(site)
    await user.type(site, '400')
    await user.clear(each)
    await user.type(each, '30')
    await user.click(
      screen.getByRole('button', { name: MotoTodayWords.SAVE_RAISE }),
    )
    expect(
      await screen.findByText(MotoTodayWords.site(0, 400)),
    ).toBeInTheDocument()
    expect(screen.getByText(MotoTodayWords.each(30))).toBeInTheDocument()
    expect(
      screen.getByText(MotoTodayWords.raised(USUAL_LIMITS)),
    ).toBeInTheDocument()
    expect(lastChange()).toEqual({
      method: 'POST',
      path: MOTO_LIMITS_PATH,
      body: { visitor: 30, site: 400 },
    })
  })

  it('sets the limits from now on (user, 2026-12-15)', async () => {
    const user = await openQuestions()
    await user.click(
      await screen.findByRole('button', { name: MotoTodayWords.RAISE }),
    )
    const each = screen.getByLabelText(MotoTodayWords.EACH_LIMIT)
    await user.clear(each)
    await user.type(each, '40')
    await user.click(
      screen.getByRole('checkbox', { name: MotoTodayWords.FROM_NOW_ON }),
    )
    await user.click(
      screen.getByRole('button', { name: MotoTodayWords.SAVE_FROM_NOW_ON }),
    )
    expect(await screen.findByText(MotoTodayWords.each(40))).toBeInTheDocument()
    // The usual now, so not a raise for today.
    expect(screen.queryByText(/Raised for today/)).toBeNull()
    expect(lastChange()?.body).toEqual({
      visitor: 40,
      site: 300,
      fromNowOn: true,
    })
  })

  it('puts raised limits back to the usual', async () => {
    const user = await openQuestions({
      motoUse: {
        limits: { visitor: 30, site: 400 },
        usual: USUAL_LIMITS,
        most: MOST_LIMITS,
        siteAsks: 0,
        people: [],
      },
    })
    await user.click(
      await screen.findByRole('button', { name: MotoTodayWords.BACK }),
    )
    expect(
      await screen.findByText(MotoTodayWords.site(0, 300)),
    ).toBeInTheDocument()
    expect(screen.queryByText(MotoTodayWords.raised(USUAL_LIMITS))).toBeNull()
    expect(lastChange()?.body).toEqual(USUAL_LIMITS)
  })

  it("says why a raise wasn't taken, and keeps the limits", async () => {
    const user = await openQuestions()
    site.failNext.set(MOTO_LIMITS_PATH, MotoLimitProblem.LIMIT)
    await user.click(
      await screen.findByRole('button', { name: MotoTodayWords.RAISE }),
    )
    await user.click(
      screen.getByRole('button', { name: MotoTodayWords.SAVE_RAISE }),
    )
    expect(await screen.findByRole('alert')).toHaveTextContent(
      MotoLimitProblem.LIMIT,
    )
    expect(screen.getByText(MotoTodayWords.site(0, 300))).toBeInTheDocument()
  })

  it('says it is loading until they come', async () => {
    vi.spyOn(api, 'questions').mockReturnValue(new Promise(() => {}))
    vi.spyOn(api, 'motoUse').mockReturnValue(new Promise(() => {}))
    await openQuestions()
    // The questions, and who used Moto today.
    expect(panel().getAllByText('Loading…')).toHaveLength(2)
  })

  it('says how long they are kept, and when there are none', async () => {
    await openQuestions()
    expect(
      await panel().findByText('No questions in the last 30 days.'),
    ).toBeVisible()
    expect(
      panel().getByText(
        'Kept 30 days, with phone numbers and emails taken out. Who asked is only Person 1, 2 and so on, for that day only.',
      ),
    ).toBeVisible()
  })

  it("says so when they can't be loaded", async () => {
    window.history.pushState(null, '', Path.ADMIN_QUESTIONS)
    site = fakeSite()
    site.failNext.set('/admin/api/questions', 'Nothing here.')
    render(<AdminPage />)
    expect(
      await screen.findByText("Couldn't load Moto's questions."),
    ).toBeVisible()
  })
})

describe('the photo library (D39)', () => {
  it('opens from the Photos tab', async () => {
    await open({}, Path.ADMIN_PHOTOS)
    expect(
      await screen.findByRole('region', { name: 'Photos and videos' }),
    ).toBeVisible()
  })
})

describe('people on the admin page (PLAN item 20)', () => {
  const CHRIS = {
    id: 1,
    name: 'Chris T.',
    email: 'chris@example.com',
    role: StaffRole.LEAD,
    races: 9,
  }

  it('shows the People list to the operator, on the Races tab', async () => {
    await openRaces({ people: [CHRIS] })
    const people = await screen.findByRole('region', {
      name: PeopleWords.TITLE,
    })
    expect(within(people).getByText('Chris T.')).toBeTruthy()
    expect(within(people).getByText(PeopleWords.races(9))).toBeTruthy()
    expect(within(people).getByText(PeopleWords.YOU)).toBeTruthy()
    expect(
      within(people).getByText(PeopleWords.intro([]), { exact: false }),
    ).toBeTruthy()
  })

  it('shows the others who can change the list, by name or email (user, 2026-12-31)', async () => {
    await openRaces({
      people: [CHRIS],
      others: [
        { email: 'pat@example.com', name: 'Pat M.' },
        { email: 'lee@example.com', name: null },
      ],
    })
    const people = await screen.findByRole('region', {
      name: PeopleWords.TITLE,
    })
    expect(PeopleWords.intro(['Pat M.', 'lee@example.com'])).toBe(
      'Who can sign in to the admin, and what they see. Only you, Pat M. and lee@example.com can change this list. Race leads pick their own races.',
    )
    expect(
      within(people).getByText(
        PeopleWords.intro(['Pat M.', 'lee@example.com']),
      ),
    ).toBeTruthy()
    const cards = within(people).getAllByRole('group', {
      name: /^(Pat M\.|lee@example\.com)$/,
    })
    expect(cards).toHaveLength(2)
    for (const card of cards) {
      expect(within(card).getByText(PeopleWords.OTHER_NOTE)).toBeTruthy()
      expect(within(card).queryByRole('button')).toBeNull()
    }
    expect(PeopleWords.OTHER_NOTE).toBe(
      "Admin, always, and can change this list. Set up outside the app, so they can't be removed here.",
    )
    expect(within(cards[0]).getByText('pat@example.com')).toBeTruthy()
    // Above the list of people the operator adds.
    const chris = within(people).getByText('Chris T.')
    expect(
      cards[1].compareDocumentPosition(chris) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(PeopleWords.intro(['Pat M.'])).toContain('Only you and Pat M. can')
  })

  it('adds someone with what they can see', async () => {
    const user = await openRaces()
    const people = await screen.findByRole('region', {
      name: PeopleWords.TITLE,
    })
    await user.type(within(people).getByLabelText(PeopleWords.NAME), 'Dana W.')
    await user.type(
      within(people).getByLabelText(PeopleWords.EMAIL),
      'dana@example.com',
    )
    await user.click(
      within(people).getByRole('button', { name: PeopleWords.ADD }),
    )
    expect(lastChange()).toEqual({
      method: Method.POST,
      path: PEOPLE_PATH,
      body: {
        name: 'Dana W.',
        email: 'dana@example.com',
        role: StaffRole.LEAD,
      },
    })
    expect(await screen.findByText(PeopleWords.added('Dana W.'))).toBeTruthy()
    expect(within(people).getByText('dana@example.com')).toBeTruthy()
  })

  it('asks before removing someone, then takes them off', async () => {
    const user = await openRaces({ people: [CHRIS] })
    const people = await screen.findByRole('region', {
      name: PeopleWords.TITLE,
    })
    await user.click(
      within(people).getByRole('button', {
        name: PeopleWords.removeOf('Chris T.'),
      }),
    )
    expect(changes()).toEqual([])
    await sayYes(user, PeopleWords.REMOVE)
    expect(lastChange()).toMatchObject({
      method: Method.DELETE,
      path: personPath(1),
    })
    await waitFor(() =>
      expect(within(people).queryByText('Chris T.')).toBeNull(),
    )
  })

  it("keeps the list from an admin who isn't the operator", async () => {
    await open(
      {
        me: { email: 'sam@example.com', role: StaffRole.ADMIN, name: 'Sam K.' },
      },
      Path.ADMIN_RACES,
      { signedInAs: 'sam@example.com' },
    )
    expect(screen.queryByRole('region', { name: PeopleWords.TITLE })).toBeNull()
    expect(site.calls.some((call) => call.path === PEOPLE_PATH)).toBe(false)
  })

  it("shows no tabs or bell until it knows who's signed in", async () => {
    let answer = () => {}
    window.history.pushState(null, '', Path.ADMIN)
    site = fakeSite({
      holdMe: new Promise<void>((done) => (answer = done)),
    })
    render(<AdminPage />)
    await screen.findByText('Loading…')
    expect(screen.queryByRole('navigation', { name: 'Admin' })).toBeNull()
    expect(screen.queryByRole('button', { name: /alerts/i })).toBeNull()
    await act(async () => answer())
    expect(
      await screen.findByRole('navigation', { name: 'Admin' }),
    ).toBeTruthy()
  })

  it('shows a race lead only their own page: no tabs, nothing of the rest', async () => {
    window.history.pushState(null, '', Path.ADMIN)
    site = fakeSite({
      me: {
        email: 'chris@example.com',
        role: StaffRole.LEAD,
        name: 'Chris T.',
      },
    })
    render(<AdminPage />)
    expect(await screen.findByText(LeadWords.welcome('Chris T.'))).toBeTruthy()
    expect(screen.queryByRole('navigation', { name: 'Admin' })).toBeNull()
    // And every race, to open and fill (user, 2026-12-31; PLAN D59).
    expect(await screen.findByRole('region', { name: W.RACES })).toBeTruthy()
    // Every address the page asked, those the fake site answers early too.
    const addresses = () =>
      vi
        .mocked(fetch)
        .mock.calls.map(
          ([input]) => new URL(String(input), 'http://localhost').pathname,
        )
    // New volunteers are theirs to approve too (user, 2026-12-30). Waited
    // for: the list may be asked for after the welcome shows.
    await waitFor(() => expect(addresses()).toContain(NEW_VOLUNTEERS_PATH))
    const asked = addresses()
    expect(asked).toContain(AdminPath.ME)
    expect(
      asked.filter(
        (path) =>
          path.startsWith('/admin/api/') &&
          path !== AdminPath.ME &&
          path !== AdminPath.HERE &&
          path !== NEW_VOLUNTEERS_PATH &&
          path !== VOLUNTEER_LIST_PATH &&
          path !== RACE_LEADS_PATH &&
          path !== CREWS_PATH,
      ),
    ).toEqual([])
  })
})

describe('new volunteers, approved or denied after the fact (PLAN item 19)', () => {
  const volunteer = (
    id: number,
    name: string,
    more: Partial<NewVolunteer> = {},
  ) => ({
    id,
    name,
    phone: '2055550142',
    signedUp: '2026-12-15T02:14:00Z',
    signedUpIn: null,
    races: ['2027-03-06', '2027-03-20'],
    homeTrack: null,
    zip: null,
    miles: null,
    warnings: [],
    takesOver: [],
    ...more,
  })
  const KIM = volunteer(1, 'Kim Lee')
  const SARA = volunteer(2, 'Sara Mitchel', {
    warnings: [VolunteerWarning.SAME_PHONE],
  })

  it('lists each with their number, races and what looks wrong', async () => {
    await openRaces({ newVolunteers: [KIM, SARA] })
    const list = await screen.findByRole('region', {
      name: NewVolunteerWords.TITLE,
    })
    const kim = within(list).getByRole('listitem', { name: 'Kim Lee' })
    expect(
      within(kim).getByRole('link', { name: '(205) 555-0142' }),
    ).toHaveAttribute('href', 'tel:+12055550142')
    expect(within(kim).getByText('2 races: Mar 6, Mar 20')).toBeTruthy()
    const sara = within(list).getByRole('listitem', { name: 'Sara Mitchel' })
    expect(within(sara).getByText(/Likely the same person/)).toBeTruthy()
    expect(within(list).queryByText(/famil|hidden/i)).toBeNull()
  })

  // Where staff decide (review, 2027-01-02).
  it('shows how far each lives, their track and zip, and warns of one far away', async () => {
    const near = volunteer(5, 'Jamie Reyes', {
      homeTrack: HomeTrack.OAK_MOUNTAIN,
      zip: '35124',
      miles: 2,
    })
    const far = volunteer(6, 'Sam Carter', {
      homeTrack: HomeTrack.OTHER,
      zip: '90210',
      miles: 1814,
    })
    await openRaces({ newVolunteers: [near, far, KIM] })
    const list = await screen.findByRole('region', {
      name: NewVolunteerWords.TITLE,
    })
    const jamie = within(
      within(list).getByRole('listitem', { name: 'Jamie Reyes' }),
    )
    expect(jamie.getByText(W.miles(2))).toBeTruthy()
    expect(jamie.getByText('Oak Mountain BMX')).toBeTruthy()
    expect(jamie.getByText(W.zip('35124'))).toBeTruthy()
    expect(jamie.queryByText(W.FAR)).toBeNull()
    const sam = within(
      within(list).getByRole('listitem', { name: 'Sam Carter' }),
    )
    expect(sam.getByText(W.FAR)).toBeTruthy()
    const kim = within(within(list).getByRole('listitem', { name: 'Kim Lee' }))
    expect(kim.getByText(W.DISTANCE_UNKNOWN)).toBeTruthy()
    expect(kim.getByText(W.ASKED_BEFORE)).toBeTruthy()
  })

  it('says where each signed up, and what approving one made in the app does (user, 2027-01-01)', async () => {
    const safari = volunteer(4, 'Sara Mitchel', {
      signedUpIn: SignedUpIn.BROWSER,
      warnings: [VolunteerWarning.IN_APP_TOO],
    })
    const app = volunteer(3, 'Sarah Mitchell', {
      signedUpIn: SignedUpIn.APP,
      warnings: [VolunteerWarning.TAKES_OVER],
      takesOver: [{ id: 4, name: 'Sara Mitchel' }],
    })
    const user = await openRaces({ newVolunteers: [safari, app, KIM] })
    const list = await screen.findByRole('region', {
      name: NewVolunteerWords.TITLE,
    })
    const item = (name: string) => within(list).getByRole('listitem', { name })
    expect(item('Sara Mitchel')).toHaveTextContent(/Signed up in the browser/)
    expect(item('Sara Mitchel')).toHaveTextContent(
      'The same number signed up in the app too. Approve that one instead: it takes these races.',
    )
    expect(item('Sarah Mitchell')).toHaveTextContent(/Signed up in the app/)
    // Who approving it removes, by name.
    expect(item('Sarah Mitchell')).toHaveTextContent(
      "Same mobile number as Sara Mitchel's sign-up, not made in the app. Approving this one can move their races here and remove that sign-up. Denying it means they can't sign up in the app again.",
    )
    // From before it was asked: just when.
    expect(item('Kim Lee')).not.toHaveTextContent(/in the (app|browser)/)
    // Removing someone asks first, as denying does.
    await user.click(
      within(item('Sarah Mitchell')).getByRole('button', { name: 'Approve' }),
    )
    expect(site.newVolunteers).toHaveLength(3)
    const ask = within(item('Sarah Mitchell')).getByRole('group', {
      name: "Move Sara Mitchel's races here and remove that sign-up? Approve only keeps both for good.",
    })
    await user.click(within(ask).getByRole('button', { name: 'Keep' }))
    expect(site.newVolunteers).toHaveLength(3)
    await user.click(
      within(item('Sarah Mitchell')).getByRole('button', { name: 'Approve' }),
    )
    await user.click(
      within(item('Sarah Mitchell')).getByRole('button', {
        name: 'Approve and move',
      }),
    )
    expect(
      await within(list).findByText(
        "Approved Sarah Mitchell, with Sara Mitchel's races.",
      ),
    ).toBeTruthy()
    expect(
      site.calls.find((call) => call.path === approvePath(3))?.body,
    ).toEqual({ takeOver: [4] })
  })

  it('names every sign-up it would take over', () => {
    const app = volunteer(3, 'Sam Mitchell', {
      warnings: [VolunteerWarning.TAKES_OVER],
      takesOver: [
        { id: 4, name: 'Pat Mitchell' },
        { id: 5, name: 'Lee Mitchell' },
      ],
    })
    expect(NewVolunteerWords.askApprove(app.takesOver)).toBe(
      "Move Pat Mitchell's and Lee Mitchell's races here and remove those sign-ups? Approve only keeps them all for good.",
    )
    expect(NewVolunteerWords.warning(VolunteerWarning.TAKES_OVER, app)).toMatch(
      /^Same mobile number as Pat Mitchell's and Lee Mitchell's sign-ups, /,
    )
  })

  it('names only the sign-ups the site did take over', async () => {
    const app = volunteer(3, 'Sarah Mitchell', {
      signedUpIn: SignedUpIn.APP,
      warnings: [VolunteerWarning.TAKES_OVER],
      takesOver: [{ id: 4, name: 'Sara Mitchel' }],
    })
    const user = await openRaces({ newVolunteers: [app] })
    const list = await screen.findByRole('region', {
      name: NewVolunteerWords.TITLE,
    })
    // Sara Mitchel was denied meanwhile: the site takes over no one.
    site.newVolunteers = [{ ...app, takesOver: [] }]
    const sarah = within(list).getByRole('listitem', { name: 'Sarah Mitchell' })
    await user.click(within(sarah).getByRole('button', { name: 'Approve' }))
    await user.click(
      within(sarah).getByRole('button', { name: 'Approve and move' }),
    )
    expect(
      await within(list).findByText('Approved Sarah Mitchell.'),
    ).toBeTruthy()
  })

  it('approves without moving anything, for two people sharing a number (user, 2027-01-01)', async () => {
    const app = volunteer(3, 'Sam Mitchell', {
      signedUpIn: SignedUpIn.APP,
      warnings: [VolunteerWarning.TAKES_OVER],
      takesOver: [{ id: 4, name: 'Pat Mitchell' }],
    })
    const user = await openRaces({ newVolunteers: [app] })
    const list = await screen.findByRole('region', {
      name: NewVolunteerWords.TITLE,
    })
    const sam = within(list).getByRole('listitem', { name: 'Sam Mitchell' })
    await user.click(within(sam).getByRole('button', { name: 'Approve' }))
    await user.click(within(sam).getByRole('button', { name: 'Approve only' }))
    expect(await within(list).findByText('Approved Sam Mitchell.')).toBeTruthy()
    expect(
      site.calls.find((call) => call.path === approvePath(3))?.body,
    ).toEqual({ takeOver: [] })
  })

  it('approves at once, and denies only once asked', async () => {
    const user = await openRaces({ newVolunteers: [KIM, SARA] })
    const list = await screen.findByRole('region', {
      name: NewVolunteerWords.TITLE,
    })
    const kim = within(list).getByRole('listitem', { name: 'Kim Lee' })
    await user.click(within(kim).getByRole('button', { name: 'Approve' }))
    expect(await within(list).findByText('Approved Kim Lee.')).toBeTruthy()
    expect(within(list).queryByRole('listitem', { name: 'Kim Lee' })).toBeNull()
    const sara = within(list).getByRole('listitem', { name: 'Sara Mitchel' })
    await user.click(within(sara).getByRole('button', { name: 'Deny' }))
    await user.click(within(sara).getByRole('button', { name: 'Keep' }))
    expect(site.newVolunteers).toHaveLength(1)
    await user.click(within(sara).getByRole('button', { name: 'Deny' }))
    await user.click(
      within(sara).getByRole('button', { name: 'Deny and remove' }),
    )
    expect(
      await within(list).findByText('Denied Sara Mitchel: off every race.'),
    ).toBeTruthy()
    // The last one done, it stays up to say so, with nobody listed.
    expect(within(list).queryByRole('listitem')).toBeNull()
    expect(within(list).queryByText(NewVolunteerWords.INTRO)).toBeNull()
  })

  it('says it in one line, and what denying does only when denying (user, 2026-12-31: "less intrusive")', async () => {
    const user = await openRaces({ newVolunteers: [KIM] })
    const list = await screen.findByRole('region', {
      name: NewVolunteerWords.TITLE,
    })
    expect(within(list).getByText(NewVolunteerWords.INTRO)).toBeTruthy()
    expect(within(list).queryByText(/sign up again/)).toBeNull()
    await user.click(within(list).getByRole('button', { name: 'Deny' }))
    expect(
      within(list).getByRole('group', { name: NewVolunteerWords.ASK_DENY }),
    ).toHaveTextContent(NewVolunteerWords.ASK_DENY)
    expect(NewVolunteerWords.INTRO).toBe(
      'Already counted on their races. Approve the ones you know; deny a fake or a duplicate, but where one was made in the app, approve that one.',
    )
    expect(NewVolunteerWords.ASK_DENY).toBe(
      // Not "or number": a denied number stays open while an approved
      // volunteer has it, so a duplicate's denial locks nobody out.
      "Take them off every race? They can't sign up again from this phone.",
    )
  })

  it('shows nothing when nobody new is waiting (user, 2026-12-31: "Hide it")', async () => {
    await openRaces({
      newVolunteers: [],
      races: [{ date: '2026-12-19', ...RACE }],
    })
    await waitFor(() =>
      expect(site.calls.some((call) => call.path === NEW_VOLUNTEERS_PATH)).toBe(
        true,
      ),
    )
    await act(async () => {})
    expect(screen.getByRole('list', { name: 'Coming up' })).toBeTruthy()
    expect(
      screen.queryByRole('region', { name: NewVolunteerWords.TITLE }),
    ).toBeNull()
  })

  it("still says so when the new volunteers can't load", async () => {
    await openRaces({
      failNext: new Map([[NEW_VOLUNTEERS_PATH, 'Offline.']]),
    })
    expect(await screen.findByText(NewVolunteerWords.LOAD_FAILED)).toBeTruthy()
  })
})

describe('a race, all in one place (user, 2026-12-31; PLAN D59)', () => {
  const DATE = '2026-12-19'
  const WHEN = 'Saturday, December 19'
  const KIM = {
    id: 7,
    firstName: 'Kim',
    lastName: 'Lee',
    phone: '2055550100',
    likes: [Job.ANNOUNCER],
    job: null,
    isNew: false,
    reminders: true,
    answer: null,
  }
  const PAT = {
    id: 8,
    firstName: 'Pat',
    lastName: "O'Neil",
    phone: '2055550101',
    likes: [],
    job: Job.REGISTRATION,
    isNew: true,
    reminders: false,
    answer: null,
  }
  const DANA = {
    ...KIM,
    id: 9,
    firstName: 'Dana',
    lastName: 'Wells',
    likes: [Job.GRILL],
    job: Job.GRILL,
    answer: CrewAnswer.NO,
  }
  const crewRace = (crew: LeadCrew['crew'], more: Partial<LeadCrew> = {}) => ({
    date: DATE,
    name: null,
    registration: '09:00',
    lead: null,
    yours: false,
    asked: false,
    crew,
    ...crewLevel(
      crew.filter((m) => m.answer !== CrewAnswer.NO).map((m) => m.job),
    ),
    ...more,
  })
  const LEADS = {
    you: null,
    leads: [
      { id: 1, name: 'Chris T.' },
      { id: 2, name: 'Dana W.' },
    ],
    races: [{ date: DATE, name: null, leadId: null }],
  }
  const listed = (
    id: number,
    name: string,
    more: Partial<ListedVolunteer> = {},
  ): ListedVolunteer => ({
    id,
    name,
    firstName: name.split(' ')[0],
    lastName: name.split(' ').slice(1).join(' '),
    phone: '2055550142',
    email: null,
    signedUp: '2026-12-15T02:14:00Z',
    signedUpIn: null,
    likes: [],
    races: [],
    isNew: false,
    homeTrack: null,
    zip: null,
    miles: null,
    helped: 0,
    ...more,
  })
  /** Everything on the Races tab, one race on with this crew. */
  const staffed = (
    crew: LeadCrew['crew'] = [KIM, PAT],
    start: Partial<FakeSite> = {},
  ): Partial<FakeSite> => ({
    races: [{ date: DATE, ...RACE }],
    crews: { races: [crewRace(crew)] },
    raceLeads: LEADS,
    ...start,
  })
  /** The race's sheet, once its crew has loaded. */
  async function theRace(start: Partial<FakeSite> = staffed()) {
    const user = await openRaces(start)
    const race = await openRace(user, /December 19/)
    await race.findByRole('region', { name: W.CREW })
    return { user, race }
  }
  const region = (race: ReturnType<typeof inSheet>, name: string) =>
    within(race.getByRole('region', { name }))
  const POSITION_NAMES = [
    'Registration',
    'Concessions',
    'Setup',
    'Greeting and loaner bikes',
    'Corner worker 1',
    'Corner worker 2',
    'Corner worker 3',
    'Announcing',
    'Finish line',
    'Gate starter',
    'Staging',
    'Grilling',
  ]

  it("shows each race's crew and lead on the Races tab's list", async () => {
    await openRaces(
      staffed([], {
        races: [
          { date: DATE, ...RACE },
          { date: '2026-12-26', ...RACE },
        ],
        crews: {
          races: [
            crewRace([]),
            crewRace([PAT, { ...KIM, job: Job.CONCESSIONS }], {
              date: '2026-12-26',
              lead: 'Chris T.',
            }),
          ],
        },
      }),
    )
    const comingUp = screen.getByRole('list', { name: 'Coming up' })
    const first = within(comingUp).getByRole('button', { name: /December 19/ })
    expect(await within(first).findByText('Needs 3 more to run')).toBeTruthy()
    expect(within(first).getByText(W.NO_LEAD)).toBeTruthy()
    const second = within(comingUp).getByRole('button', {
      name: /December 26/,
    })
    expect(within(second).getByText('Needs 1 more to run')).toBeTruthy()
    expect(within(second).getByText('Race lead: Chris T.')).toBeTruthy()
  })

  it('has no separate Crews, Race leads or Volunteer list any more', async () => {
    await theRace()
    for (const name of [
      'Crews',
      'Your crews',
      'Race leads',
      'Volunteer list',
    ]) {
      expect(screen.queryByRole('region', { name })).toBeNull()
    }
  })

  it('opens a race with its lead, every position and who could help', async () => {
    const { race } = await theRace()
    expect(race.getByRole('region', { name: W.LEAD })).toBeTruthy()
    expect(race.getByRole('region', { name: W.COULD_HELP })).toBeTruthy()
    const crew = region(race, W.CREW)
    const pickers = POSITION_NAMES.map((name) =>
      crew.getByLabelText(W.who(name)),
    )
    expect(crew.getAllByRole('combobox')).toEqual(pickers)
    expect(crew.getByLabelText(W.who('Registration'))).toHaveDisplayValue(
      "Pat O'Neil",
    )
    expect(crew.getByLabelText(W.who('Announcing'))).toHaveDisplayValue(W.OPEN)
    expect(
      crew
        .getByRole('link', { name: "Call Pat O'Neil, (205) 555-0101" })
        .getAttribute('href'),
    ).toBe('tel:+12055550101')
  })

  it('lists those who like a position first, and says where each is now', async () => {
    const { race } = await theRace(
      staffed([KIM, PAT, { ...DANA, answer: null, job: Job.SETUP }]),
    )
    const announcing = region(race, W.CREW).getByLabelText(W.who('Announcing'))
    expect(
      within(announcing)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([
      W.OPEN,
      'Kim Lee (likes this)',
      "Pat O'Neil (now Registration)",
      'Dana Wells (now Setup)',
    ])
  })

  it('fills a position with someone coming, and opens it again', async () => {
    const { user, race } = await theRace()
    const crew = region(race, W.CREW)
    await user.selectOptions(
      crew.getByLabelText(W.who('Announcing')),
      'Kim Lee (likes this)',
    )
    expect(await race.findByText(W.saved('Kim Lee', 'Announcing'))).toBeTruthy()
    expect(site.crews.races[0].crew[0].job).toBe(Job.ANNOUNCER)
    expect(crew.getByLabelText(W.who('Announcing'))).toHaveDisplayValue(
      'Kim Lee',
    )
    await user.selectOptions(crew.getByLabelText(W.who('Registration')), W.OPEN)
    expect(await race.findByText(W.saved("Pat O'Neil", null))).toBeTruthy()
    expect(site.crews.races[0].crew[1].job).toBeNull()
  })

  it('moves the one in a position out when it goes to someone else (user: "I could just make them the announcer")', async () => {
    const { user, race } = await theRace(
      staffed([{ ...KIM, job: Job.ANNOUNCER }, PAT]),
    )
    const crew = region(race, W.CREW)
    await user.selectOptions(
      crew.getByLabelText(W.who('Announcing')),
      "Pat O'Neil (now Registration)",
    )
    expect(
      await race.findByText(W.replaced("Pat O'Neil", 'Announcing', 'Kim Lee')),
    ).toBeTruthy()
    expect(site.crews.races[0].crew.map((m) => m.job)).toEqual([
      null,
      Job.ANNOUNCER,
    ])
    expect(crew.getByLabelText(W.who('Announcing'))).toHaveDisplayValue(
      "Pat O'Neil",
    )
    expect(crew.getByLabelText(W.who('Registration'))).toHaveDisplayValue(
      W.OPEN,
    )
  })

  it('keeps a change when an older load of the crew comes back after it', async () => {
    const { user, race } = await theRace()
    const fetchNow = vi.mocked(fetch).getMockImplementation()!
    let answer: (() => void) | undefined
    vi.mocked(fetch).mockImplementation((input, init) => {
      const isCrews =
        new URL(String(input), 'http://localhost').pathname === CREWS_PATH &&
        (init?.method ?? Method.GET) === Method.GET
      if (!isCrews) return fetchNow(input, init)
      // Answered as the crew is now, but only once the change is made.
      const old = fetchNow(input, init)
      return new Promise((resolve) => {
        answer = () => resolve(old)
      })
    })
    await user.click(race.getByRole('button', { name: "Don't save" }))
    await openRace(user, /December 19/)
    await waitFor(() => expect(answer).toBeDefined())
    const crew = region(inSheet(), W.CREW)
    await user.click(crew.getByRole('button', { name: W.give('Kim') }))
    expect(
      await inSheet().findByText(W.saved('Kim Lee', 'Announcing')),
    ).toBeTruthy()
    await act(async () => answer!())
    expect(crew.getByLabelText(W.who('Announcing'))).toHaveDisplayValue(
      'Kim Lee',
    )
  })

  it('loads the crew again when a change fails, so nobody gone stays up', async () => {
    const { user, race } = await theRace()
    // Kim has just been taken off the crew, as a denial elsewhere would.
    site.crews = { races: [crewRace([PAT])] }
    await user.click(
      region(race, W.CREW).getByRole('button', { name: W.give('Kim') }),
    )
    expect(await race.findByText(CrewJobProblem.NO_CREW)).toBeTruthy()
    await waitFor(() =>
      expect(
        region(race, W.CREW).queryByRole('listitem', { name: 'Kim Lee' }),
      ).toBeNull(),
    )
  })

  it("says who was moved out when the one picked then couldn't be given it", async () => {
    const { user, race } = await theRace(
      staffed([{ ...KIM, job: Job.ANNOUNCER }, PAT]),
    )
    site.failNext.set(crewJobPath(DATE, PAT.id), 'Not now.')
    await user.selectOptions(
      region(race, W.CREW).getByLabelText(W.who('Announcing')),
      "Pat O'Neil (now Registration)",
    )
    expect(
      await race.findByText(
        W.notReplaced('Kim Lee', 'Announcing', "Pat O'Neil", 'Not now.'),
      ),
    ).toBeTruthy()
  })

  it("offers nobody for a Corner who's already on another Corner", async () => {
    const { race } = await theRace(
      staffed([
        { ...KIM, job: Job.CORNER },
        { ...PAT, job: Job.CORNER },
      ]),
    )
    const second = region(race, W.CREW).getByLabelText(W.who('Corner worker 2'))
    expect(
      within(second)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([W.OPEN, "Pat O'Neil"])
  })

  it('shows no old message when a race is opened again', async () => {
    const { user, race } = await theRace()
    await user.click(
      region(race, W.CREW).getByRole('button', { name: W.give('Kim') }),
    )
    expect(await race.findByText(W.saved('Kim Lee', 'Announcing'))).toBeTruthy()
    await user.click(race.getByRole('button', { name: "Don't save" }))
    const again = await openRace(user, /December 19/)
    await again.findByRole('region', { name: W.CREW })
    expect(again.queryByText(W.saved('Kim Lee', 'Announcing'))).toBeNull()
  })

  it('offers each person one tap, at the first open position they like', async () => {
    const { race } = await theRace(
      staffed([{ ...KIM, likes: [Job.ANNOUNCER, Job.GRILL] }, PAT]),
    )
    expect(
      region(race, W.CREW).getAllByRole('button', { name: W.give('Kim') }),
    ).toHaveLength(1)
  })

  it('shows each number and email address, for a phone or a computer', async () => {
    const { race } = await theRace(
      staffed([KIM, PAT], {
        volunteerList: [listed(21, 'Lee Carter', { email: 'lee@example.com' })],
      }),
    )
    const crew = region(race, W.CREW)
    expect(
      crew.getByRole('link', { name: "Call Pat O'Neil, (205) 555-0101" }),
    ).toHaveTextContent('(205) 555-0101')
    const lee = within(
      region(race, W.COULD_HELP).getByRole('listitem', { name: 'Lee Carter' }),
    )
    expect(
      lee.getByRole('link', { name: 'Call Lee Carter, (205) 555-0142' }),
    ).toHaveTextContent('(205) 555-0142')
    expect(lee.getByText('lee@example.com')).toBeTruthy()
  })

  it('gives an open position in one tap to someone coming who likes it', async () => {
    const { user, race } = await theRace()
    const crew = region(race, W.CREW)
    expect(crew.getByText(W.suggest('Kim Lee'))).toBeTruthy()
    // Only where it's open and they're not placed: nobody likes Setup.
    expect(crew.getAllByText(/likes this and isn't placed/)).toHaveLength(1)
    await user.click(crew.getByRole('button', { name: W.give('Kim') }))
    expect(await race.findByText(W.saved('Kim Lee', 'Announcing'))).toBeTruthy()
    expect(site.crews.races[0].crew[0].job).toBe(Job.ANNOUNCER)
    expect(crew.queryByText(W.suggest('Kim Lee'))).toBeNull()
  })

  it('offers no one-tap give on a position someone already has', async () => {
    const jo = { ...KIM, id: 10, firstName: 'Jo', likes: [Job.REGISTRATION] }
    const { race } = await theRace(staffed([PAT, jo]))
    const crew = region(race, W.CREW)
    expect(crew.queryByText(W.suggest('Jo Lee'))).toBeNull()
    expect(crew.queryByRole('button', { name: W.give('Jo') })).toBeNull()
  })

  it("lists who's coming but not placed, and who can't make it, with their answers", async () => {
    const { race } = await theRace(
      staffed([KIM, { ...PAT, answer: CrewAnswer.YES }, DANA], {
        crews: {
          races: [
            crewRace([KIM, { ...PAT, answer: CrewAnswer.YES }, DANA], {
              asked: true,
            }),
          ],
        },
      }),
    )
    const crew = region(race, W.CREW)
    expect(crew.getByText(W.answers(1, 1, 1))).toBeTruthy()
    const unplaced = within(crew.getByRole('list', { name: W.UNPLACED }))
    const kim = unplaced.getByRole('listitem', { name: 'Kim Lee' })
    expect(within(kim).getByText('Likes: Announcing.')).toBeTruthy()
    expect(within(kim).getByText(W.NOT_ANSWERED)).toBeTruthy()
    expect(within(kim).queryByText(W.NO_REMINDERS)).toBeNull()
    expect(
      within(kim)
        .getByRole('link', { name: 'Call Kim Lee, (205) 555-0100' })
        .getAttribute('href'),
    ).toBe('tel:+12055550100')
    // Pat has a position, so isn't listed as unplaced; New and no reminders
    // show by his position.
    expect(unplaced.queryByRole('listitem', { name: "Pat O'Neil" })).toBeNull()
    const pat = crew.getByRole('listitem', { name: 'Registration' })
    expect(within(pat).getByText(W.NEW)).toBeTruthy()
    expect(within(pat).getByText(W.NO_REMINDERS)).toBeTruthy()
    expect(within(pat).getByText(W.COMING)).toBeTruthy()
    const cant = within(crew.getByRole('list', { name: W.CANT_TITLE }))
    const dana = cant.getByRole('listitem', { name: 'Dana Wells' })
    expect(within(dana).getByText(W.was('Grilling'))).toBeTruthy()
    expect(crew.getByLabelText(W.who('Grilling'))).toHaveDisplayValue(W.OPEN)
  })

  it('says nothing of an answer not yet given before the evening question', async () => {
    const { race } = await theRace(
      staffed([KIM, { ...PAT, answer: CrewAnswer.YES }]),
    )
    const crew = region(race, W.CREW)
    expect(crew.getByText(W.answers(1, 0, 0))).toBeTruthy()
    expect(crew.queryByText(W.NOT_ANSWERED)).toBeNull()
  })

  it('lists one given a job someone else has among those not placed', async () => {
    const { race } = await theRace(
      staffed([PAT, { ...KIM, job: Job.REGISTRATION }]),
    )
    const unplaced = within(
      region(race, W.CREW).getByRole('list', { name: W.UNPLACED }),
    )
    const kim = unplaced.getByRole('listitem', { name: 'Kim Lee' })
    expect(within(kim).getByText(W.alsoGiven('Registration'))).toBeTruthy()
  })

  it('says when nobody is on the crew yet', async () => {
    const { race } = await theRace(staffed([]))
    expect(region(race, W.CREW).getByText(W.NOBODY)).toBeTruthy()
  })

  it('sets the race lead in the sheet, and the list shows it', async () => {
    const { user, race } = await theRace()
    const lead = region(race, W.LEAD).getByLabelText(W.LEAD)
    expect(lead).toHaveDisplayValue(W.NO_LEAD)
    await user.selectOptions(lead, 'Chris T.')
    expect(await race.findByText(W.leadSaved(WHEN, 'Chris T.'))).toBeTruthy()
    expect(site.raceLeads.races[0].leadId).toBe(1)
    await user.click(race.getByRole('button', { name: "Don't save" }))
    const comingUp = screen.getByRole('list', { name: 'Coming up' })
    const row = within(comingUp).getByRole('button', { name: /December 19/ })
    expect(await within(row).findByText('Race lead: Chris T.')).toBeTruthy()
  })

  it('shows who could help: volunteers not on this race, those who like an open position first', async () => {
    const { race } = await theRace(
      staffed([KIM, PAT], {
        volunteerList: [
          listed(KIM.id, 'Kim Lee', { races: [DATE] }),
          listed(20, 'Sam Ortiz', { races: ['2027-01-02'] }),
          listed(21, 'Lee Carter', {
            likes: [Job.GRILL],
            email: 'lee@example.com',
          }),
          listed(22, 'Jo Bishop', {
            likes: [Job.REGISTRATION],
            isNew: true,
            phone: '2055550177',
            email: 'jo@example.com',
          }),
        ],
      }),
    )
    const help = region(race, W.COULD_HELP)
    const people = help
      .getAllByRole('listitem')
      .map((item) => item.getAttribute('aria-label'))
    // Registration is Pat's, so Jo's like is for a filled one.
    expect(people).toEqual(['Lee Carter', 'Sam Ortiz', 'Jo Bishop'])
    const lee = within(help.getByRole('listitem', { name: 'Lee Carter' }))
    expect(lee.getByText('Likes: Grilling.')).toBeTruthy()
    expect(lee.getByText(W.NO_RACES)).toBeTruthy()
    expect(
      lee.getByRole('link', { name: W.emailLabel('Lee Carter') }),
    ).toHaveAttribute('href', 'mailto:lee@example.com')
    const sam = within(help.getByRole('listitem', { name: 'Sam Ortiz' }))
    expect(sam.getByText(W.otherRaces(1))).toBeTruthy()
    expect(sam.getByText(W.NO_EMAIL)).toBeTruthy()
    const jo = within(help.getByRole('listitem', { name: 'Jo Bishop' }))
    expect(jo.getByText(W.NEW)).toBeTruthy()
    expect(
      jo.getByRole('link', { name: 'Call Jo Bishop, (205) 555-0177' }),
    ).toHaveAttribute('href', 'tel:+12055550177')
    const group = new URL(
      help.getByRole('link', { name: 'Email these 2' }).getAttribute('href')!,
    )
    expect(group.protocol).toBe('mailto:')
    expect(group.searchParams.get('bcc')).toBe('lee@example.com,jo@example.com')
    expect(group.searchParams.get('subject')).toBe(W.SUBJECT)
  })

  it('shows the first few who could help, then all on a tap, and emails them all', async () => {
    const many = Array.from({ length: 8 }, (_, i) =>
      listed(100 + i, `Racer ${i}`, { email: `racer${i}@example.com` }),
    )
    const { user, race } = await theRace(staffed([], { volunteerList: many }))
    const help = region(race, W.COULD_HELP)
    expect(help.getAllByRole('listitem')).toHaveLength(5)
    const group = help.getByRole('link', { name: 'Email these 8' })
    expect(
      new URL(group.getAttribute('href')!).searchParams.get('bcc')!.split(','),
    ).toHaveLength(8)
    await user.click(help.getByRole('button', { name: W.showAll(8) }))
    expect(help.getAllByRole('listitem')).toHaveLength(8)
    expect(help.queryByRole('button', { name: W.showAll(8) })).toBeNull()
  })

  it('keeps an odd address whole, for one or the group', async () => {
    const odd = 'sam?subject=hi&x#y@example.com'
    const { race } = await theRace(
      staffed([], { volunteerList: [listed(20, 'Sam Ortiz', { email: odd })] }),
    )
    const help = region(race, W.COULD_HELP)
    const one = new URL(
      help
        .getByRole('link', { name: W.emailLabel('Sam Ortiz') })
        .getAttribute('href')!,
    )
    expect(one.hash).toBe('')
    expect(one.search).toBe('')
    expect(decodeURIComponent(one.pathname)).toBe(odd)
    const group = new URL(
      help.getByRole('link', { name: 'Email this one' }).getAttribute('href')!,
    )
    expect(group.hash).toBe('')
    expect(group.searchParams.get('bcc')).toBe(odd)
  })

  it('still shows who could help when a stored address has half an emoji', async () => {
    const { race } = await theRace(
      staffed([], {
        volunteerList: [
          listed(20, 'Sam Ortiz', { email: 'sam\ud83d@example.com' }),
        ],
      }),
    )
    const group = region(race, W.COULD_HELP).getByRole('link', {
      name: 'Email this one',
    })
    expect(new URL(group.getAttribute('href')!).searchParams.get('bcc')).toBe(
      'sam\ufffd@example.com',
    )
  })

  it('splits a big group into emails short enough for any mail app', async () => {
    const many = Array.from({ length: 90 }, (_, i) =>
      listed(100 + i, `Racer ${String(i).padStart(2, '0')}`, {
        email: `a.fairly.long.volunteer.address.${i}@example.com`,
      }),
    )
    const { race } = await theRace(staffed([], { volunteerList: many }))
    const links = region(race, W.COULD_HELP).getAllByRole('link', {
      name: /^Email \d+ to \d+$/,
    })
    expect(links.length).toBeGreaterThan(1)
    // Each part's numbers say exactly who is in it, and the parts run on.
    let next = 1
    const bcc = links.flatMap((link) => {
      const href = link.getAttribute('href')!
      expect(href.length).toBeLessThanOrEqual(2000)
      const them = new URL(href).searchParams.get('bcc')!.split(',')
      expect(link).toHaveAccessibleName(
        `Email ${next} to ${next + them.length - 1}`,
      )
      next += them.length
      return them
    })
    expect(bcc).toEqual(many.map((v) => v.email))
  })

  it('says who could help signed up in the app (user, 2027-01-01)', async () => {
    const { race } = await theRace(
      staffed([], {
        volunteerList: [
          listed(20, 'Sam Ortiz', { signedUpIn: SignedUpIn.APP }),
          listed(21, 'Lee Carter', { signedUpIn: SignedUpIn.BROWSER }),
          listed(22, 'Kim Lee'),
        ],
      }),
    )
    const could = region(race, W.COULD_HELP)
    expect(
      could.getByRole('listitem', { name: 'Sam Ortiz' }),
    ).toHaveTextContent(W.signedUpIn(SignedUpIn.APP))
    expect(
      could.getByRole('listitem', { name: 'Lee Carter' }),
    ).toHaveTextContent(W.signedUpIn(SignedUpIn.BROWSER))
    expect(
      could.getByRole('listitem', { name: 'Kim Lee' }),
    ).not.toHaveTextContent(/Signed up in/)
  })

  it('offers no group email when nobody who could help has one', async () => {
    const { race } = await theRace(
      staffed([], { volunteerList: [listed(20, 'Sam Ortiz')] }),
    )
    expect(
      region(race, W.COULD_HELP).queryByRole('link', { name: /^Email/ }),
    ).toBeNull()
  })

  it('says when everyone is on the race, and when nobody has joined', async () => {
    const { race } = await theRace(
      staffed([KIM], {
        volunteerList: [listed(KIM.id, 'Kim Lee', { races: [DATE] })],
      }),
    )
    expect(region(race, W.COULD_HELP).getByText(W.NONE_TO_ASK)).toBeTruthy()
    cleanup()
    const empty = await theRace(staffed([], { volunteerList: [] }))
    expect(region(empty.race, W.COULD_HELP).getByText(W.NO_LIST)).toBeTruthy()
  })

  it('drops someone denied under New volunteers from who could help at once', async () => {
    const samNew: NewVolunteer = {
      ...JO_NEW,
      id: 20,
      name: 'Sam Ortiz',
      phone: '2055550142',
    }
    const user = await openRaces(
      staffed([], {
        newVolunteers: [samNew],
        volunteerList: [listed(20, 'Sam Ortiz'), listed(21, 'Lee Carter')],
      }),
    )
    const fresh = await screen.findByRole('region', {
      name: NewVolunteerWords.TITLE,
    })
    await within(fresh).findByRole('listitem', { name: 'Sam Ortiz' })
    await user.click(within(fresh).getByRole('button', { name: 'Deny' }))
    await user.click(
      within(fresh).getByRole('button', { name: 'Deny and remove' }),
    )
    await within(fresh).findByText('Denied Sam Ortiz: off every race.')
    const race = await openRace(user, /December 19/)
    const help = within(await race.findByRole('region', { name: W.COULD_HELP }))
    expect(
      help.getAllByRole('listitem').map((i) => i.getAttribute('aria-label')),
    ).toEqual(['Lee Carter'])
  })

  it("shows no stale crew when it can't load again", async () => {
    const { user, race } = await theRace()
    const fetchNow = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation((input, init) =>
      new URL(String(input), 'http://localhost').pathname === CREWS_PATH
        ? Promise.resolve(new Response('', { status: 500 }))
        : fetchNow(input, init),
    )
    await user.selectOptions(
      region(race, W.LEAD).getByLabelText(W.LEAD),
      'Chris T.',
    )
    expect(await race.findByText(W.LOAD_FAILED)).toBeTruthy()
    expect(race.queryByRole('region', { name: W.CREW })).toBeNull()
    expect(race.queryByText('Kim Lee')).toBeNull()
    // Nor on the race's line in Coming up.
    await user.click(race.getByRole('button', { name: "Don't save" }))
    const comingUp = screen.getByRole('list', { name: 'Coming up' })
    const row = within(comingUp).getByRole('button', { name: /December 19/ })
    expect(within(row).queryByText(/more to run|race lead/i)).toBeNull()
  })

  it('has no crew to fill for a postponed race', async () => {
    const user = await openRaces(
      staffed([], {
        races: [{ date: DATE, ...RACE, state: RaceState.POSTPONED }],
        crews: { races: [] },
      }),
    )
    const race = await openRace(user, /December 19/)
    expect(await race.findByText(W.NOT_ON)).toBeTruthy()
    expect(race.queryByRole('region', { name: W.CREW })).toBeNull()
  })

  it("counts a denied volunteer off the race's line at once", async () => {
    const patNew: NewVolunteer = {
      ...JO_NEW,
      id: PAT.id,
      name: "Pat O'Neil",
      phone: PAT.phone,
      races: [DATE],
    }
    const user = await openRaces(
      staffed([PAT], {
        newVolunteers: [patNew],
        crews: { races: [crewRace([PAT])] },
      }),
    )
    const comingUp = screen.getByRole('list', { name: 'Coming up' })
    const row = within(comingUp).getByRole('button', { name: /December 19/ })
    expect(await within(row).findByText('Needs 2 more to run')).toBeTruthy()
    const fresh = screen.getByRole('region', { name: NewVolunteerWords.TITLE })
    await within(fresh).findByRole('listitem', { name: "Pat O'Neil" })
    await user.click(within(fresh).getByRole('button', { name: 'Deny' }))
    await user.click(
      within(fresh).getByRole('button', { name: 'Deny and remove' }),
    )
    expect(await within(row).findByText('Needs 3 more to run')).toBeTruthy()
  })

  it('puts New volunteers at the top of the Races tab', async () => {
    await openRaces(
      staffed([], {
        newVolunteers: [JO_NEW],
      }),
    )
    const fresh = await screen.findByRole('region', {
      name: NewVolunteerWords.TITLE,
    })
    const comingUp = screen.getByRole('list', { name: 'Coming up' })
    expect(
      fresh.compareDocumentPosition(comingUp) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  // Race leads manage every volunteer and every race, as admins do (user,
  // 2027-01-01: "They have the authority to make changes to volunteers on
  // all races and manage all volunteers").
  describe('managing volunteers (user, 2027-01-01)', () => {
    const SARAH = listed(20, 'Sarah Mitchell', {
      email: 'sarah@example.com',
      signedUpIn: SignedUpIn.APP,
      likes: [Job.FINISH, Job.STAGING],
      races: [DATE],
      isNew: true,
    })
    const KIM_LISTED = listed(KIM.id, 'Kim Lee', {
      phone: KIM.phone,
      email: 'kim@example.com',
      races: [DATE],
    })
    const LEE = listed(21, 'Lee Carter', { phone: '2055550177' })
    const card = () =>
      within(screen.getByRole('region', { name: W.VOLUNTEERS }))
    const row = (name: string) => card().getByRole('listitem', { name })

    it('lists everyone on the volunteer list, to find, filter and email', async () => {
      await openRaces(staffed([KIM, PAT], { volunteerList: [SARAH, LEE] }))
      expect(await card().findByText(W.listIntro(2))).toBeTruthy()
      const sarah = within(row('Sarah Mitchell'))
      expect(sarah.getByText(W.NEW)).toBeTruthy()
      expect(sarah.getByText(W.likes(['Finish line', 'Staging']))).toBeTruthy()
      expect(sarah.getByText(W.helpingAt(['Dec 19']))).toBeTruthy()
      // Signed up at 8:14 pm on Dec 14, the track's time.
      expect(sarah.getByText(W.joined('Dec 14', SignedUpIn.APP))).toBeTruthy()
      expect(within(row('Lee Carter')).getByText(W.NO_RACES)).toBeTruthy()
      expect(within(row('Lee Carter')).getByText(W.NO_EMAIL)).toBeTruthy()
      expect(
        card()
          .getByRole('link', { name: W.emailThem(1) })
          .getAttribute('href'),
      ).toContain('bcc=sarah@example.com')
    })

    it('finds by name or number, and shows those on no race yet', async () => {
      const user = await openRaces(
        staffed([KIM, PAT], { volunteerList: [SARAH, LEE] }),
      )
      const find = await card().findByLabelText(W.FIND)
      await user.type(find, '555-0177')
      expect(
        card().queryByRole('listitem', { name: 'Sarah Mitchell' }),
      ).toBeNull()
      expect(row('Lee Carter')).toBeTruthy()
      await user.clear(find)
      await user.type(find, 'sarah')
      expect(row('Sarah Mitchell')).toBeTruthy()
      expect(card().queryByRole('listitem', { name: 'Lee Carter' })).toBeNull()
      await user.clear(find)
      await user.type(find, 'nobody')
      expect(card().getByText(W.NONE_FOUND)).toBeTruthy()
      await user.clear(find)
      await user.click(card().getByRole('button', { name: W.noRacesYet(1) }))
      expect(
        card().queryByRole('listitem', { name: 'Sarah Mitchell' }),
      ).toBeNull()
      expect(row('Lee Carter')).toBeTruthy()
      await user.click(card().getByRole('button', { name: W.everyone(2) }))
      expect(row('Sarah Mitchell')).toBeTruthy()
    })

    // To tell who's real, and who to ask first (user, 2027-01-02: "Show
    // distance on volunteer list. Need to be able to sort/filter by
    // volunteer stats, distance, etc").
    describe('where they live, and how much they help (user, 2027-01-02)', () => {
      const JAMIE = listed(30, 'Jamie Reyes', {
        homeTrack: HomeTrack.OAK_MOUNTAIN,
        zip: '35124',
        miles: 4,
        helped: 3,
        races: [DATE],
        signedUp: '2026-12-04T15:00:00Z',
      })
      const DANA = listed(31, 'Dana Brooks', {
        homeTrack: HomeTrack.FOUNTAIN_CITY,
        zip: '36067',
        miles: 62,
        helped: 1,
        signedUp: '2026-12-28T15:00:00Z',
      })
      const SAM = listed(32, 'Sam Carter', {
        homeTrack: HomeTrack.OTHER,
        zip: '90210',
        miles: 1814,
        isNew: true,
        signedUp: '2027-01-02T15:00:00Z',
      })
      const ROBIN = listed(33, 'Robin Ellis', { helped: 2 })
      // By name, as the site sends them.
      const EVERYONE = [DANA, JAMIE, ROBIN, SAM]
      const names = () =>
        card()
          .getAllByRole('listitem')
          .map((item) => item.getAttribute('aria-label'))
      const open = () =>
        openRaces(staffed([KIM, PAT], { volunteerList: EVERYONE }))

      it('shows each one closest first, with their track, zip and races helped', async () => {
        await open()
        await card().findByText(W.listIntro(4))
        expect(names()).toEqual([
          'Jamie Reyes',
          'Dana Brooks',
          'Sam Carter',
          // Signed up before it was asked: last.
          'Robin Ellis',
        ])
        const jamie = within(row('Jamie Reyes'))
        expect(jamie.getByText(W.miles(4))).toBeTruthy()
        expect(jamie.getByText('Oak Mountain BMX')).toBeTruthy()
        expect(jamie.getByText(W.zip('35124'))).toBeTruthy()
        expect(jamie.getByText(W.helped(3))).toBeTruthy()
        expect(within(row('Dana Brooks')).getByText(W.helped(1))).toBeTruthy()
        const sam = within(row('Sam Carter'))
        expect(sam.getByText('1,814 mi')).toBeTruthy()
        expect(sam.getByText(W.helped(0))).toBeTruthy()
        expect(sam.getByText(W.FAR)).toBeTruthy()
        const robin = within(row('Robin Ellis'))
        expect(robin.getByText(W.DISTANCE_UNKNOWN)).toBeTruthy()
        expect(robin.getByText(W.ASKED_BEFORE)).toBeTruthy()
        // Only those not approved yet are worth a call first.
        expect(within(row('Dana Brooks')).queryByText(W.FAR)).toBeNull()
      })

      it('says "Hasn\'t helped yet", and counts one race as one', () => {
        expect(W.helped(0)).toBe("Hasn't helped yet.")
        expect(W.helped(1)).toBe('Helped at 1 race.')
        expect(W.helped(3)).toBe('Helped at 3 races.')
        expect(W.miles(1814)).toBe('1,814 mi')
      })

      it('warns of one not approved yet who lives over 100 miles away', async () => {
        const near = listed(34, 'Near Newman', { isNew: true, miles: 100 })
        const far = listed(35, 'Far Newman', { isNew: true, miles: 101 })
        await openRaces(staffed([KIM, PAT], { volunteerList: [far, near] }))
        await card().findByText(W.listIntro(2))
        expect(within(row('Far Newman')).getByText(W.FAR)).toBeTruthy()
        expect(within(row('Near Newman')).queryByText(W.FAR)).toBeNull()
      })

      it('sorts by races helped, newest sign-ups and name', async () => {
        const user = await open()
        const sort = await card().findByLabelText(W.SORT_BY)
        await user.selectOptions(sort, W.SORTS.MOST_HELPED)
        expect(names()).toEqual([
          'Jamie Reyes',
          'Robin Ellis',
          'Dana Brooks',
          'Sam Carter',
        ])
        await user.selectOptions(sort, W.SORTS.NEWEST)
        // Robin joined Dec 15 (14, the track's time), Jamie Dec 4.
        expect(names()).toEqual([
          'Sam Carter',
          'Dana Brooks',
          'Robin Ellis',
          'Jamie Reyes',
        ])
        await user.selectOptions(sort, W.SORTS.NAME)
        expect(names()).toEqual([
          'Dana Brooks',
          'Jamie Reyes',
          'Robin Ellis',
          'Sam Carter',
        ])
      })

      it('shows only those within a distance, leaving out those not known', async () => {
        const user = await open()
        const far = await card().findByLabelText(W.HOW_FAR)
        await user.selectOptions(far, W.within(10))
        expect(names()).toEqual(['Jamie Reyes'])
        await user.selectOptions(far, W.within(50))
        expect(names()).toEqual(['Jamie Reyes'])
        await user.selectOptions(far, W.within(25))
        expect(names()).toEqual(['Jamie Reyes'])
        await user.selectOptions(far, W.ANY_DISTANCE)
        expect(names()).toHaveLength(4)
      })

      it('shows one 30 miles away within 50, not within 25', async () => {
        const mid = listed(38, 'Pat Morgan', { miles: 30 })
        const user = await openRaces(
          staffed([KIM, PAT], { volunteerList: [DANA, JAMIE, mid] }),
        )
        const far = await card().findByLabelText(W.HOW_FAR)
        await user.selectOptions(far, W.within(25))
        expect(names()).toEqual(['Jamie Reyes'])
        await user.selectOptions(far, W.within(50))
        expect(names()).toEqual(['Jamie Reyes', 'Pat Morgan'])
      })

      // A zip that isn't on the Census list: made up, or a PO box.
      it('says so of a zip not on the map, apart from one never asked', async () => {
        const odd = listed(39, 'Odd Zipp', {
          homeTrack: HomeTrack.OTHER,
          zip: '99999',
        })
        await openRaces(staffed([KIM, PAT], { volunteerList: [odd, ROBIN] }))
        await card().findByText(W.listIntro(2))
        expect(within(row('Odd Zipp')).getByText(W.NOT_ON_MAP)).toBeTruthy()
        expect(within(row('Odd Zipp')).getByText(W.zip('99999'))).toBeTruthy()
        expect(
          within(row('Robin Ellis')).getByText(W.DISTANCE_UNKNOWN),
        ).toBeTruthy()
      })

      it('takes in one at the edge of the distance', async () => {
        const edge = listed(36, 'Edge Evans', { miles: 10 })
        const past = listed(37, 'Past Evans', { miles: 11 })
        const user = await openRaces(
          staffed([KIM, PAT], { volunteerList: [edge, past] }),
        )
        await user.selectOptions(
          await card().findByLabelText(W.HOW_FAR),
          W.within(10),
        )
        expect(names()).toEqual(['Edge Evans'])
      })

      it('shows Oak Mountain families, those not approved yet, and those who never helped', async () => {
        const user = await open()
        await card().findByText(W.listIntro(4))
        await user.click(card().getByRole('button', { name: W.oakMountain(1) }))
        expect(names()).toEqual(['Jamie Reyes'])
        await user.click(card().getByRole('button', { name: W.notApproved(1) }))
        expect(names()).toEqual(['Sam Carter'])
        await user.click(card().getByRole('button', { name: W.neverHelped(1) }))
        expect(names()).toEqual(['Sam Carter'])
        // With how far, too.
        await user.click(card().getByRole('button', { name: W.everyone(4) }))
        await user.selectOptions(card().getByLabelText(W.HOW_FAR), W.within(50))
        expect(names()).toEqual(['Jamie Reyes'])
      })
    })

    it('finds a number typed with the country code', async () => {
      const user = await openRaces(
        staffed([KIM, PAT], { volunteerList: [SARAH, LEE] }),
      )
      await user.type(await card().findByLabelText(W.FIND), '+1 205-555-0177')
      expect(row('Lee Carter')).toBeTruthy()
      expect(
        card().queryByRole('listitem', { name: 'Sarah Mitchell' }),
      ).toBeNull()
      // While it's still being typed, too.
      await user.clear(card().getByLabelText(W.FIND))
      await user.type(card().getByLabelText(W.FIND), '+1 205 555 01')
      expect(row('Lee Carter')).toBeTruthy()
      expect(row('Sarah Mitchell')).toBeTruthy()
    })

    it("says, in the off-season, that there's no race to put them on", async () => {
      const user = await openRaces(
        staffed([], { races: [], crews: { races: [] }, volunteerList: [LEE] }),
      )
      await user.click(
        await card().findByRole('button', {
          name: W.changeLabel('Lee Carter'),
        }),
      )
      const races = region(inSheet(), W.THEIR_RACES)
      expect(races.getByText(W.NO_RACES_ON)).toBeTruthy()
      expect(races.queryByText(W.ON_EVERY_RACE)).toBeNull()
    })

    it('shows details changed elsewhere while their sheet is open', async () => {
      const user = await openRaces(
        staffed([KIM, PAT], { volunteerList: [SARAH] }),
      )
      await user.click(
        await card().findByRole('button', {
          name: W.changeLabel('Sarah Mitchell'),
        }),
      )
      // Changed on her own page meanwhile; the sheet's next load has it.
      site.volunteerList = [{ ...SARAH, lastName: 'Cole', name: 'Sarah Cole' }]
      await user.click(
        region(inSheet(), W.THEIR_RACES).getByRole('button', {
          name: /^Put on [A-Z]/,
        }),
      )
      await waitFor(() =>
        expect(inSheet().getByLabelText(W.LAST_NAME)).toHaveValue('Cole'),
      )
    })

    it('keeps what is being typed when the sheet loads again', async () => {
      const user = await openRaces(
        staffed([KIM, PAT], { volunteerList: [SARAH] }),
      )
      await user.click(
        await card().findByRole('button', {
          name: W.changeLabel('Sarah Mitchell'),
        }),
      )
      await user.type(inSheet().getByLabelText(W.LAST_NAME), '-Cole')
      await user.click(
        region(inSheet(), W.THEIR_RACES).getByRole('button', {
          name: /^Put on [A-Z]/,
        }),
      )
      expect(await inSheet().findByText(/^Sarah Mitchell is on /)).toBeTruthy()
      expect(inSheet().getByLabelText(W.LAST_NAME)).toHaveValue('Mitchell-Cole')
    })

    it('keeps the focus on Save after saving a new name', async () => {
      const user = await openRaces(
        staffed([KIM, PAT], { volunteerList: [SARAH] }),
      )
      await user.click(
        await card().findByRole('button', {
          name: W.changeLabel('Sarah Mitchell'),
        }),
      )
      await user.type(inSheet().getByLabelText(W.LAST_NAME), '-Cole')
      const save = inSheet().getByRole('button', { name: W.SAVE })
      await user.click(save)
      expect(
        await inSheet().findByText(W.detailsSaved('Sarah Mitchell-Cole')),
      ).toBeTruthy()
      expect(save.isConnected).toBe(true)
      expect(document.activeElement).toBe(save)
    })

    it('says why taking them off the list failed, beside its button', async () => {
      const user = await openRaces(
        staffed([KIM, PAT], { volunteerList: [KIM_LISTED] }),
      )
      await user.click(
        await card().findByRole('button', { name: W.changeLabel('Kim Lee') }),
      )
      site.failNext.set(volunteerPath(KIM.id), 'Not now.')
      await user.click(
        inSheet().getByRole('button', { name: W.takeOffList('Kim') }),
      )
      await sayYes(user, W.YES_OFF_LIST)
      const off = region(inSheet(), W.OFF_LIST)
      expect((await off.findByRole('alert')).textContent).toBe('Not now.')
    })

    it('says so on the list when the volunteer was taken off by someone else', async () => {
      const user = await openRaces(
        staffed([KIM, PAT], { volunteerList: [KIM_LISTED, LEE] }),
      )
      await user.click(
        await card().findByRole('button', { name: W.changeLabel('Kim Lee') }),
      )
      site.volunteerList = [LEE]
      await user.click(inSheet().getByRole('button', { name: W.SAVE }))
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
      expect((await card().findByRole('alert')).textContent).toBe(
        CrewProblem.NO_VOLUNTEER,
      )
    })

    it('loads New volunteers again after a change to a volunteer', async () => {
      const user = await openRaces(
        staffed([KIM, PAT], { volunteerList: [SARAH] }),
      )
      const loads = () =>
        site.calls.filter(
          (call) =>
            call.path === NEW_VOLUNTEERS_PATH && call.method === Method.GET,
        ).length
      await user.click(
        await card().findByRole('button', {
          name: W.changeLabel('Sarah Mitchell'),
        }),
      )
      const before = loads()
      await user.click(inSheet().getByRole('button', { name: W.SAVE }))
      await waitFor(() => expect(loads()).toBe(before + 1))
      // And after putting them on a race, as it shows their races.
      await user.click(
        region(inSheet(), W.THEIR_RACES).getByRole('button', {
          name: /^Put on [A-Z]/,
        }),
      )
      await waitFor(() => expect(loads()).toBe(before + 2))
    })

    it("clears New volunteers' load failure once it loads again", async () => {
      const user = await openRaces({
        ...staffed([KIM, PAT], { volunteerList: [SARAH] }),
        failNext: new Map([[NEW_VOLUNTEERS_PATH, 'Offline.']]),
      })
      expect(
        await screen.findByText(NewVolunteerWords.LOAD_FAILED),
      ).toBeTruthy()
      await user.click(
        await card().findByRole('button', {
          name: W.changeLabel('Sarah Mitchell'),
        }),
      )
      await user.click(inSheet().getByRole('button', { name: W.SAVE }))
      await waitFor(() =>
        expect(screen.queryByText(NewVolunteerWords.LOAD_FAILED)).toBeNull(),
      )
    })

    it('shows in the off-season, with no race on', async () => {
      await openRaces(
        staffed([], { races: [], crews: { races: [] }, volunteerList: [LEE] }),
      )
      expect(await card().findByText(W.listIntro(1))).toBeTruthy()
      expect(row('Lee Carter')).toBeTruthy()
    })

    it("fixes a volunteer's details", async () => {
      const user = await openRaces(
        staffed([KIM, PAT], { volunteerList: [SARAH, LEE] }),
      )
      await user.click(
        await card().findByRole('button', {
          name: W.changeLabel('Sarah Mitchell'),
        }),
      )
      const sheet = inSheet()
      expect(
        sheet.getByRole('heading', { name: 'Sarah Mitchell' }),
      ).toBeTruthy()
      const last = sheet.getByLabelText(W.LAST_NAME)
      await user.clear(last)
      await user.type(last, 'Mitchell-Cole')
      await user.click(sheet.getByRole('button', { name: 'Staging' }))
      await user.click(sheet.getByRole('button', { name: 'Setup' }))
      await user.click(sheet.getByRole('button', { name: W.SAVE }))
      expect(
        // Beside Save, in view.
        await region(inSheet(), W.PERSON_DETAILS).findByText(
          W.detailsSaved('Sarah Mitchell-Cole'),
        ),
      ).toBeTruthy()
      expect(lastChange()).toEqual({
        method: Method.POST,
        path: volunteerPath(20),
        body: {
          firstName: 'Sarah',
          lastName: 'Mitchell-Cole',
          phone: '(205) 555-0142',
          email: 'sarah@example.com',
          // In the sign-up's order.
          likes: [Job.SETUP, Job.FINISH],
        },
      })
      expect(row('Sarah Mitchell-Cole')).toBeTruthy()
    })

    it('keeps no email as none, and says what was wrong', async () => {
      const user = await openRaces(
        staffed([KIM, PAT], { volunteerList: [SARAH] }),
      )
      await user.click(
        await card().findByRole('button', {
          name: W.changeLabel('Sarah Mitchell'),
        }),
      )
      await user.clear(inSheet().getByLabelText(W.EMAIL_ADDRESS))
      site.failNext.set(volunteerPath(20), 'Not now.')
      await user.click(inSheet().getByRole('button', { name: W.SAVE }))
      expect((await inSheet().findByRole('alert')).textContent).toBe('Not now.')
      expect((lastChange()!.body as { email: unknown }).email).toBeNull()
    })

    it('takes a volunteer off one of their races, and puts them on one', async () => {
      const user = await openRaces(
        staffed([KIM, PAT], { volunteerList: [KIM_LISTED] }),
      )
      await user.click(
        await card().findByRole('button', { name: W.changeLabel('Kim Lee') }),
      )
      const races = within(
        inSheet().getByRole('region', { name: W.THEIR_RACES }),
      )
      const when = 'Sat, Dec 19'
      expect(
        within(races.getByRole('listitem', { name: when })).getByText(
          W.NO_POSITION,
        ),
      ).toBeTruthy()
      await user.click(races.getByRole('button', { name: W.takeOffOn(when) }))
      expect(await races.findByText(W.offRace('Kim Lee', when))).toBeTruthy()
      expect(lastChange()).toMatchObject({
        method: Method.DELETE,
        path: crewJobPath(DATE, KIM.id),
      })
      expect(races.getByText(W.NO_RACES)).toBeTruthy()
      expect(races.getByLabelText(W.PUT_ON_A_RACE)).toHaveDisplayValue(when)
      await user.click(
        races.getByRole('button', { name: W.putOnDate('Dec 19') }),
      )
      expect(await races.findByText(W.onRace('Kim Lee', when))).toBeTruthy()
      expect(lastChange()).toMatchObject({
        method: Method.PUT,
        path: crewJobPath(DATE, KIM.id),
      })
      expect(races.getByText(W.ON_EVERY_RACE)).toBeTruthy()
    })

    it('takes a volunteer off the list, once asked', async () => {
      const user = await openRaces(
        staffed([KIM, PAT], { volunteerList: [KIM_LISTED, LEE] }),
      )
      await user.click(
        await card().findByRole('button', { name: W.changeLabel('Kim Lee') }),
      )
      await user.click(
        inSheet().getByRole('button', { name: W.takeOffList('Kim') }),
      )
      expect(changes()).toEqual([])
      await sayYes(user, W.YES_OFF_LIST)
      expect(await card().findByText(W.offList('Kim Lee'))).toBeTruthy()
      expect(lastChange()).toEqual({
        method: Method.DELETE,
        path: volunteerPath(KIM.id),
        body: undefined,
      })
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(card().queryByRole('listitem', { name: 'Kim Lee' })).toBeNull()
    })

    it('puts someone who could help on a race, then takes them off', async () => {
      const { user, race } = await theRace(
        staffed([PAT], { volunteerList: [{ ...KIM_LISTED, races: [] }] }),
      )
      await user.click(
        region(race, W.COULD_HELP).getByRole('button', {
          name: W.putOnLabel('Kim Lee'),
        }),
      )
      // Below the crew, as it says.
      expect(
        await region(race, W.COULD_HELP).findByText(W.putOn('Kim Lee')),
      ).toBeTruthy()
      expect(lastChange()).toMatchObject({
        method: Method.PUT,
        path: crewJobPath(DATE, KIM.id),
      })
      // The volunteer list, behind the sheet, has it too.
      const listed = () =>
        within(
          within(
            screen.getByRole('region', { name: W.VOLUNTEERS, hidden: true }),
          ).getByRole('listitem', { name: 'Kim Lee', hidden: true }),
        )
      await waitFor(() =>
        expect(listed().getByText(W.helpingAt(['Dec 19']))).toBeTruthy(),
      )
      const crew = region(race, W.CREW)
      await user.click(
        crew.getByRole('button', { name: W.takeOffLabel('Kim Lee') }),
      )
      expect(await race.findByText(W.takenOff('Kim Lee'))).toBeTruthy()
      expect(lastChange()).toMatchObject({
        method: Method.DELETE,
        path: crewJobPath(DATE, KIM.id),
      })
      expect(
        region(race, W.COULD_HELP).getByRole('listitem', { name: 'Kim Lee' }),
      ).toBeTruthy()
    })

    it('takes someone in a position off, opening it again', async () => {
      const { user, race } = await theRace(
        staffed([KIM, PAT], {
          volunteerList: [KIM_LISTED, listed(PAT.id, "Pat O'Neil")],
        }),
      )
      const crew = region(race, W.CREW)
      await user.click(
        crew.getByRole('button', { name: W.takeOffLabel("Pat O'Neil") }),
      )
      expect(await race.findByText(W.takenOff("Pat O'Neil"))).toBeTruthy()
      expect(crew.getByLabelText(W.who('Registration'))).toHaveDisplayValue(
        W.OPEN,
      )
    })
  })

  describe('for a race lead (user, 2026-12-31: "Race leads should see all races")', () => {
    /** Chris, a race lead, signed in. */
    async function leadSees(start: Partial<FakeSite> = staffed()) {
      window.history.pushState(null, '', Path.ADMIN)
      site = fakeSite({
        me: {
          email: 'chris@example.com',
          role: StaffRole.LEAD,
          name: 'Chris T.',
        },
        ...start,
      })
      const user = userEvent.setup()
      render(<AdminPage />)
      const races = await screen.findByRole('region', { name: W.RACES })
      return { user, races }
    }

    it('lists every race, theirs marked, with each crew and lead', async () => {
      const { races } = await leadSees(
        staffed([], {
          crews: {
            races: [
              crewRace([]),
              crewRace([PAT], {
                date: '2026-12-26',
                lead: 'Chris T.',
                yours: true,
              }),
            ],
          },
        }),
      )
      const first = await within(races).findByRole('button', {
        name: /December 19/,
      })
      expect(within(first).getByText('Needs 3 more to run')).toBeTruthy()
      expect(within(first).getByText(W.NO_LEAD)).toBeTruthy()
      expect(within(first).queryByText(W.YOURS)).toBeNull()
      const second = within(races).getByRole('button', { name: /December 26/ })
      expect(within(second).getByText(W.YOURS)).toBeTruthy()
    })

    it('opens any race to fill its positions and set its lead, but not its times', async () => {
      const { user, races } = await leadSees()
      await user.click(
        await within(races).findByRole('button', { name: /December 19/ }),
      )
      const race = inSheet()
      const crew = within(await race.findByRole('region', { name: W.CREW }))
      expect(race.queryByLabelText('Starts')).toBeNull()
      expect(race.queryByRole('button', { name: 'Save' })).toBeNull()
      expect(race.queryByRole('button', { name: 'Cancel the race' })).toBeNull()
      await user.click(crew.getByRole('button', { name: W.give('Kim') }))
      expect(
        await race.findByText(W.saved('Kim Lee', 'Announcing')),
      ).toBeTruthy()
      expect(site.crews.races[0].crew[0].job).toBe(Job.ANNOUNCER)
      await user.selectOptions(
        within(race.getByRole('region', { name: W.LEAD })).getByLabelText(
          W.LEAD,
        ),
        'Chris T.',
      )
      expect(await race.findByText(W.leadSaved(WHEN, 'Chris T.'))).toBeTruthy()
    })

    it('says when there are no races', async () => {
      const { races } = await leadSees(staffed([], { crews: { races: [] } }))
      expect(await within(races).findByText(W.NO_RACES_ON)).toBeTruthy()
    })

    it('lets them manage every volunteer too (user, 2027-01-01)', async () => {
      const { user } = await leadSees(
        staffed([KIM, PAT], {
          volunteerList: [listed(KIM.id, 'Kim Lee', { races: [DATE] })],
        }),
      )
      const list = within(
        await screen.findByRole('region', { name: W.VOLUNTEERS }),
      )
      await user.click(
        await list.findByRole('button', { name: W.changeLabel('Kim Lee') }),
      )
      await user.click(
        inSheet().getByRole('button', { name: W.takeOffOn('Sat, Dec 19') }),
      )
      expect(
        await inSheet().findByText(W.offRace('Kim Lee', 'Sat, Dec 19')),
      ).toBeTruthy()
    })

    it('keeps New volunteers at the top of their page', async () => {
      await leadSees(
        staffed([], {
          newVolunteers: [JO_NEW],
        }),
      )
      expect(
        await screen.findByRole('region', { name: NewVolunteerWords.TITLE }),
      ).toBeTruthy()
    })
  })
})
