// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CREW_PATH,
  CrewLevel,
  Job,
  MY_ANSWER_PATH,
  MY_CREW_PATH,
  MY_REMINDERS_PATH,
  VOLUNTEER_HEADER,
  type CrewRace,
  type CrewSeason,
  type SignUp,
} from '../../shared/crew'
import { HOME_TRACKS, HomeTrack } from '../../shared/homeTrack'
import { CrewAnswer } from '../../shared/crewReminders'
import { VOLUNTEER_KEY, isSignedUp } from '../volunteerKey'
import { CHECK_WAIT_MS } from '../humanCheck'
import { VolunteerPage } from './VolunteerPage'
import { VolunteerWords as W, leadWords } from './volunteerWords'
import { PushPath } from '../../shared/alerts'
import { AlertsWords } from '../components/alertsWords'
import { SITE_APP } from '../../shared/adminApp'
import { SafariBar } from '../homeScreen'
import { SITE_NAV_CLASS } from '../navigation'
import { PUSH_KEY } from '../test/fakeApi'
import { listenForInstall } from '../installApp'
import { installOffer } from '../test/installOffer'
import { FAKE_ENDPOINT, FAKE_KEYS, fakePush } from '../test/fakePush'

const race = (date: string, more: Partial<CrewRace> = {}): CrewRace => ({
  date,
  name: null,
  registration: '12:00',
  lead: 'Chris T.',
  level: CrewLevel.SHORT,
  short: 3,
  open: [],
  ...more,
})

const RACES = [
  race('2027-03-06', { level: CrewLevel.RUNS_WELL, short: 0 }),
  race('2027-03-13', { lead: null }),
  race('2027-04-03', { name: 'Gold Cup', level: CrewLevel.SHORT, short: 2 }),
  race('2027-05-01'),
]

const SARAH: SignUp = {
  firstName: 'Sarah',
  lastName: 'Mitchell',
  phone: '2055550142',
  email: 'sarah@example.com',
  likes: [Job.FINISH],
  races: ['2027-03-13'],
  homeTrack: HomeTrack.OAK_MOUNTAIN,
  zip: '35124',
}

let season: CrewSeason
let sent: { path: string; headers: Headers; body: unknown }[]
/** The site's alert key; null while alerts aren't set up. */
let pushKey: string | null
/** The site answers a change of reminders without making it. */
let stuck: boolean
/** The site turns an answer away with this. */
let answerProblem: string | null

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'
const ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'

/** On their page, an iPhone in Safari opens the app's steps from the box at the top. */
const showMe = async () =>
  userEvent.click(await screen.findByRole('button', { name: W.SHOW_ME }))

beforeEach(() => {
  season = {
    check: null,
    races: RACES,
    mine: null,
    reminders: false,
    answers: {},
  }
  sent = []
  pushKey = null
  stuck = false
  answerProblem = null
  vi.stubGlobal(
    'fetch',
    vi.fn(async (path: string, init: RequestInit = {}) => {
      const body = init.body ? JSON.parse(init.body as string) : undefined
      sent.push({ path, headers: new Headers(init.headers), body })
      if (path === PushPath.KEY) {
        return pushKey === null
          ? Response.json({ error: 'Not set up' }, { status: 503 })
          : Response.json({ key: pushKey })
      }
      if (path === MY_ANSWER_PATH) {
        if (answerProblem !== null)
          return Response.json({ error: answerProblem }, { status: 404 })
        season = {
          ...season,
          answers: { ...season.answers, [body.date]: body.answer },
        }
      }
      if (path === MY_REMINDERS_PATH && !stuck) {
        season = { ...season, reminders: body.on === true }
      }
      if (path === MY_CREW_PATH) {
        if (body?.phone === '555') {
          return Response.json(
            { error: 'Give a mobile number with its area code.' },
            { status: 400 },
          )
        }
        if (init.method === 'DELETE') season = { ...season, mine: null }
        else {
          const { check: _check, ...mine } = body
          season = { ...season, mine }
        }
      }
      return Response.json(season)
    }),
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  // A tab bar a test put in.
  document.querySelectorAll(`.${SITE_NAV_CLASS}`).forEach((bar) => bar.remove())
})

const raceButton = (name: RegExp) => screen.findByRole('button', { name })

describe('"Still coming?" (user, 2026-12-31)', () => {
  beforeEach(() => {
    localStorage.setItem(VOLUNTEER_KEY, 'phone-1-'.padEnd(43, 'x'))
    // Sarah helps at the race on Saturday, March 13.
    season = { ...season, mine: SARAH }
    vi.useFakeTimers({ toFake: ['Date'] })
  })
  afterEach(() => vi.useRealTimers())

  /** 10 am at the track on Wednesday, March 10: the first reminder. */
  const FIRST_REMINDER = new Date('2027-03-10T16:00:00Z')

  it('asks from the first reminder, and takes a yes, a change, and a no', async () => {
    vi.setSystemTime(FIRST_REMINDER)
    const user = userEvent.setup()
    render(<VolunteerPage />)
    const card = await screen.findByRole('region', {
      name: W.stillComing('Saturday'),
    })
    expect(within(card).getByText(W.registration('12:00 pm'))).toBeTruthy()
    expect(within(card).getByText(leadWords(null))).toBeTruthy()
    await user.click(within(card).getByRole('button', { name: W.YES }))
    expect(await within(card).findByText(W.coming('Saturday'))).toBeTruthy()
    expect(within(card).getByText(W.LEAD_SEES)).toBeTruthy()
    expect(sent.find((call) => call.path === MY_ANSWER_PATH)).toMatchObject({
      body: { date: '2027-03-13', answer: CrewAnswer.YES },
    })
    expect(
      sent
        .find((call) => call.path === MY_ANSWER_PATH)!
        .headers.get(VOLUNTEER_HEADER),
    ).toBe('phone-1-'.padEnd(43, 'x'))
    await user.click(
      within(card).getByRole('button', { name: W.CHANGE_ANSWER }),
    )
    await user.click(within(card).getByRole('button', { name: W.NO }))
    expect(await within(card).findByText(W.NOT_COMING)).toBeTruthy()
    expect(within(card).getByText(W.NOT_COMING_MORE)).toBeTruthy()
    expect(
      sent.filter((call) => call.path === MY_ANSWER_PATH).at(-1)?.body,
    ).toEqual({ date: '2027-03-13', answer: CrewAnswer.NO })
  })

  it('shows an answer already given', async () => {
    vi.setSystemTime(FIRST_REMINDER)
    season = { ...season, answers: { '2027-03-13': CrewAnswer.NO } }
    render(<VolunteerPage />)
    const card = await screen.findByRole('region', {
      name: W.stillComing('Saturday'),
    })
    expect(within(card).getByText(W.NOT_COMING)).toBeTruthy()
    expect(within(card).queryByRole('button', { name: W.YES })).toBeNull()
  })

  it('says tomorrow, and today, as the race comes', async () => {
    // 5 pm the evening before.
    vi.setSystemTime(new Date('2027-03-12T23:00:00Z'))
    const { unmount } = render(<VolunteerPage />)
    expect(
      await screen.findByRole('region', { name: W.stillComing('tomorrow') }),
    ).toBeTruthy()
    unmount()
    vi.setSystemTime(new Date('2027-03-13T15:00:00Z'))
    render(<VolunteerPage />)
    expect(
      await screen.findByRole('region', { name: W.stillComing('today') }),
    ).toBeTruthy()
  })

  it("doesn't ask before the first reminder, nor about a race they aren't helping at", async () => {
    vi.setSystemTime(new Date('2027-03-10T15:59:00Z'))
    const { unmount } = render(<VolunteerPage />)
    expect(await screen.findByRole('region', { name: W.HELPING })).toBeTruthy()
    expect(screen.queryByRole('button', { name: W.YES })).toBeNull()
    unmount()
    // March 6 is three days off at 10 am on March 3, but isn't hers.
    vi.setSystemTime(new Date('2027-03-03T16:00:00Z'))
    render(<VolunteerPage />)
    expect(await screen.findByRole('region', { name: W.HELPING })).toBeTruthy()
    expect(screen.queryByRole('button', { name: W.YES })).toBeNull()
  })

  it('says what went wrong, and keeps the question', async () => {
    vi.setSystemTime(FIRST_REMINDER)
    answerProblem = "You're not helping at that race."
    const user = userEvent.setup()
    render(<VolunteerPage />)
    const card = await screen.findByRole('region', {
      name: W.stillComing('Saturday'),
    })
    await user.click(within(card).getByRole('button', { name: W.YES }))
    expect(await within(card).findByText(answerProblem)).toBeTruthy()
    expect(within(card).getByRole('button', { name: W.YES })).toBeTruthy()
  })
})

describe("a volunteer's reminders, by site alerts (user, 2026-12-31)", () => {
  beforeEach(() => {
    pushKey = PUSH_KEY
    localStorage.setItem(VOLUNTEER_KEY, 'phone-1-'.padEnd(43, 'x'))
  })

  it('turns reminders on for this phone once signed up, and off again', async () => {
    const push = fakePush()
    season = { ...season, mine: SARAH }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await user.click(await screen.findByRole('button', { name: W.REMIND_ME }))
    expect(await screen.findByText(W.REMINDERS_ON)).toBeTruthy()
    expect(push.asked).toBe(1)
    const asked = sent.find((call) => call.path === MY_REMINDERS_PATH)!
    expect(asked.body).toEqual({
      endpoint: FAKE_ENDPOINT,
      keys: FAKE_KEYS,
      on: true,
    })
    expect(asked.headers.get(VOLUNTEER_HEADER)).toBe('phone-1-'.padEnd(43, 'x'))
    await user.click(screen.getByRole('button', { name: W.STOP_REMINDERS }))
    expect(await screen.findByText(W.REMINDERS_OFF)).toBeTruthy()
    expect(
      sent.filter((call) => call.path === MY_REMINDERS_PATH).at(-1)?.body,
    ).toEqual({ on: false })
    expect(
      await screen.findByRole('button', { name: W.REMIND_ME }),
    ).toBeTruthy()
  })

  it('lets a phone whose alerts were blocked since still stop reminders', async () => {
    fakePush({ permission: 'denied' })
    season = { ...season, mine: SARAH, reminders: true }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await user.click(
      await screen.findByRole('button', { name: W.STOP_REMINDERS }),
    )
    expect(await screen.findByText(W.REMINDERS_OFF)).toBeTruthy()
    expect(
      sent.filter((call) => call.path === MY_REMINDERS_PATH).at(-1)?.body,
    ).toEqual({ on: false })
  })

  it("doesn't say reminders are off when they aren't", async () => {
    fakePush({
      subscription: { endpoint: FAKE_ENDPOINT, key: new Uint8Array() },
    })
    season = { ...season, mine: SARAH, reminders: true }
    stuck = true
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await user.click(
      await screen.findByRole('button', { name: W.STOP_REMINDERS }),
    )
    await waitFor(() =>
      expect(sent.some((call) => call.path === MY_REMINDERS_PATH)).toBe(true),
    )
    expect(await screen.findByText(AlertsWords.FAILED)).toBeTruthy()
    expect(screen.queryByText(W.REMINDERS_OFF)).toBeNull()
    expect(screen.getByText(W.REMINDERS_ON)).toBeTruthy()
  })

  it("says so when reminders didn't turn on", async () => {
    fakePush()
    season = { ...season, mine: SARAH }
    stuck = true
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await user.click(await screen.findByRole('button', { name: W.REMIND_ME }))
    expect(await screen.findByText(W.REMINDERS_FAILED)).toBeTruthy()
    expect(screen.queryByText(W.REMINDERS_ON)).toBeNull()
  })

  it('shows Stop at once, while the phone is still being checked', async () => {
    fakePush()
    season = { ...season, mine: SARAH, reminders: true }
    let answer: (got: Response) => void = () => {}
    const keyAnswer = new Promise<Response>((done) => (answer = done))
    const plain = fetch
    vi.stubGlobal(
      'fetch',
      vi.fn((path: string, init?: RequestInit) =>
        path === PushPath.KEY ? keyAnswer : plain(path, init),
      ),
    )
    render(<VolunteerPage />)
    expect(
      await screen.findByRole('button', { name: W.STOP_REMINDERS }),
    ).toBeTruthy()
    answer(Response.json({ key: PUSH_KEY }))
  })

  it("says so when the phone's alerts are blocked", async () => {
    fakePush({ answer: 'denied' })
    season = { ...season, mine: SARAH }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await user.click(await screen.findByRole('button', { name: W.REMIND_ME }))
    expect(await screen.findByText(W.REMINDERS_BLOCKED)).toBeTruthy()
    expect(sent.some((call) => call.path === MY_REMINDERS_PATH)).toBe(false)
  })

  // Someone who scans the QR code gets Safari: just the form, nothing to
  // puzzle over first (user, 2027-01-01).
  it('shows an iPhone in Safari only the form before signing up', async () => {
    fakePush({ userAgent: IPHONE })
    render(<VolunteerPage />)
    expect(await screen.findByLabelText(W.FIRST_NAME)).toBeTruthy()
    await waitFor(() =>
      expect(sent.some((call) => call.path === PushPath.KEY)).toBe(true),
    )
    expect(screen.queryByText(W.INSTALL)).toBeNull()
    expect(document.querySelector('.get-app')).toBeNull()
  })

  // The arrow is fixed at Safari's button while the steps scroll with the
  // page (user, 2027-01-01: "Arrow only with steps").
  it('shows the arrow only while the steps are on screen', async () => {
    fakePush({ userAgent: IPHONE })
    type Seen = { isIntersecting: boolean; intersectionRatio: number }
    let seen: (entries: Seen[]) => void = () => {}
    let asked: IntersectionObserverInit | undefined
    const watched: Element[] = []
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: typeof seen, options?: IntersectionObserverInit) {
          seen = callback
          asked = options
        }
        observe(element: Element) {
          watched.push(element)
        }
        disconnect() {}
      },
    )
    // The site's tab bar, fixed over the bottom 64px of the screen.
    const tabBar = document.createElement('nav')
    tabBar.className = SITE_NAV_CLASS
    tabBar.style.position = 'fixed'
    tabBar.getBoundingClientRect = () =>
      ({ top: window.innerHeight - 64, height: 64 }) as DOMRect
    document.body.append(tabBar)
    season = { ...season, mine: SARAH }
    render(<VolunteerPage />)
    await showMe()
    await screen.findByText(W.INSTALL)
    const arrow = () => document.querySelector('.get-app__arrow--share')
    // The box the steps are in beats with the arrow, and only while it
    // shows (user, 2027-01-01: "A").
    const beating = () =>
      document.querySelector('.get-app')?.classList.contains('get-app--beat')
    expect(arrow()).toBeNull()
    expect(beating()).toBe(false)
    // It watches the row of taps itself, all of it in view above the tab
    // bar (review, 2027-01-01).
    expect(watched[0]?.textContent).toContain(
      AlertsWords.rowSays[SafariBar.SHARE],
    )
    expect(watched[0]?.textContent).not.toContain(W.INSTALL)
    expect(asked?.rootMargin).toBe('0px 0px -64px 0px')
    // Told as it crosses all of it in view, and as it leaves.
    expect(asked?.threshold).toEqual([0, 0.99])
    // Both in step with the page's clock, wherever in the beat it is: 3.7s
    // in is 0.1s into the third (review, 2027-01-01).
    const now = vi.spyOn(performance, 'now').mockReturnValue(3700)
    const inStep = (phase: string) => {
      for (const beat of [arrow(), document.querySelector('.get-app')]) {
        const style = (beat as HTMLElement).style
        expect(style.getPropertyValue('--get-app-beat')).toBe('1200ms')
        expect(style.getPropertyValue('--get-app-phase')).toBe(phase)
      }
    }
    act(() => seen([{ isIntersecting: true, intersectionRatio: 1 }]))
    expect(arrow()).not.toBeNull()
    expect(beating()).toBe(true)
    inStep('-100ms')
    // Told again while still all in view: the beat carries on, not restarted.
    now.mockReturnValue(5000)
    act(() => seen([{ isIntersecting: true, intersectionRatio: 1 }]))
    inStep('-100ms')
    // Part of it scrolled away: no arrow.
    act(() => seen([{ isIntersecting: true, intersectionRatio: 0.98 }]))
    expect(arrow()).toBeNull()
    expect(beating()).toBe(false)
    // A browser's rounding can keep all of it just short of 1. Back on
    // screen, both take the clock's place in the beat again.
    now.mockReturnValue(8450)
    act(() => seen([{ isIntersecting: true, intersectionRatio: 0.995 }]))
    expect(arrow()).not.toBeNull()
    inStep('-50ms')
    now.mockRestore()
    act(() => seen([{ isIntersecting: false, intersectionRatio: 0 }]))
    expect(arrow()).toBeNull()
    expect(beating()).toBe(false)
  })

  // Only what the tab bar really covers at the bottom (review, 2027-01-01).
  it.each([
    // Wider, as an iPhone turned sideways, it sits in the header.
    ['in the header', '', { top: 0, height: 44 }, '-0px'],
    // Hidden while the keyboard is up: no size at all.
    ['hidden', 'fixed', { top: 0, height: 0 }, '-0px'],
    // Pushed partly below the screen.
    ['partly below', 'fixed', { top: 768 - 30, height: 64 }, '-30px'],
    // Wholly below it.
    ['below', 'fixed', { top: 768 + 10, height: 64 }, '-0px'],
  ])(
    'counts only what the tab bar covers where it is %s',
    async (_, position, rect, margin) => {
      fakePush({ userAgent: IPHONE })
      vi.stubGlobal('innerHeight', 768)
      let asked: IntersectionObserverInit | undefined
      vi.stubGlobal(
        'IntersectionObserver',
        class {
          constructor(_: unknown, options?: IntersectionObserverInit) {
            asked = options
          }
          observe() {}
          disconnect() {}
        },
      )
      const tabBar = document.createElement('nav')
      tabBar.className = SITE_NAV_CLASS
      tabBar.style.position = position
      tabBar.getBoundingClientRect = () => rect as DOMRect
      document.body.append(tabBar)
      season = { ...season, mine: SARAH }
      render(<VolunteerPage />)
      await showMe()
      await screen.findByText(W.INSTALL)
      await waitFor(() =>
        expect(asked?.rootMargin).toBe(`0px 0px ${margin} 0px`),
      )
    },
  )

  it("tells an iPhone that's signed up in Safari how to get reminders", async () => {
    fakePush({ userAgent: IPHONE })
    season = { ...season, mine: SARAH }
    render(<VolunteerPage />)
    expect(await screen.findByText(W.NOT_YET)).toBeTruthy()
    await showMe()
    expect(await screen.findByText(W.INSTALL)).toBeTruthy()
    expect(screen.getByText(AlertsWords.rowSays[SafariBar.SHARE])).toBeTruthy()
    expect(document.querySelector('.get-app__arrow--share')).not.toBeNull()
    expect(screen.queryByRole('button', { name: W.REMIND_ME })).toBeNull()
    // The sign-up comes along into the app, in the site's cookie, so there's
    // no form to fill in again (user, 2027-01-01: "Build it").
    const then = screen.getByText(
      AlertsWords.thenOpen(SITE_APP.title, W.INSTALL_THERE),
    )
    expect(then.textContent).toMatch(/My races\. You're already signed up/)
    // Why: more than reminders (user, 2027-01-01: "they also need the app to
    // improve the volunteer experience").
    expect(W.PERKS.join(' ')).toMatch(/reminder before each race.*one tap/)
    for (const perk of W.PERKS) expect(screen.getByText(perk)).toBeTruthy()
    expect(then.textContent).not.toMatch(/sign up there|staff|again/)
    // Only into an app added after signing up: one they already had doesn't
    // get it (review, 2027-01-01).
    expect(screen.getByText(W.HAVE_IT)).toBeTruthy()
    expect(screen.queryByText(AlertsWords.HAVE_IT)).toBeNull()
  })

  // Chrome on an iPhone gets the written steps: the copy into the app is
  // proven only for Safari (review, 2027-01-01).
  it('tells an iPhone in another browser to find the sign-up on the volunteer page', async () => {
    fakePush({ userAgent: IPHONE.replace('Version/18.2 ', 'CriOS/131.0 ') })
    season = { ...season, mine: SARAH }
    render(<VolunteerPage />)
    await showMe()
    expect(
      await screen.findByText(
        AlertsWords.thenOpen(SITE_APP.title, W.INSTALL_ELSEWHERE_THERE),
      ),
    ).toBeTruthy()
    expect(document.querySelector('.get-app__arrow')).toBeNull()
    expect(screen.queryByText(/already signed up/)).toBeNull()
    expect(screen.getByText(W.HAVE_IT)).toBeTruthy()
  })

  it('says the race lead will call where a browser has no alerts', async () => {
    fakePush({ supported: false })
    season = { ...season, mine: SARAH }
    render(<VolunteerPage />)
    expect(await screen.findByText(W.NO_REMINDERS_HERE)).toBeTruthy()
  })

  it("offers nothing where the site's alerts aren't set up", async () => {
    pushKey = null
    fakePush({ userAgent: IPHONE })
    season = { ...season, mine: SARAH }
    render(<VolunteerPage />)
    await screen.findByRole('heading', { name: W.welcome('Sarah') })
    await waitFor(() =>
      expect(sent.some((call) => call.path === PushPath.KEY)).toBe(true),
    )
    expect(screen.queryByRole('region', { name: W.REMIND_ME })).toBeNull()
  })

  it("still lets them stop reminders where the site's alerts won't load", async () => {
    pushKey = null
    fakePush({ userAgent: IPHONE })
    season = { ...season, mine: SARAH, reminders: true }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await user.click(
      await screen.findByRole('button', { name: W.STOP_REMINDERS }),
    )
    expect(await screen.findByText(W.REMINDERS_OFF)).toBeTruthy()
    expect(screen.queryByText(W.INSTALL)).toBeNull()
    expect(screen.queryByText(W.NOT_YET)).toBeNull()
  })

  it('lets an iPhone in Safari stop reminders that are on', async () => {
    fakePush({ userAgent: IPHONE })
    season = { ...season, mine: SARAH, reminders: true }
    render(<VolunteerPage />)
    expect(
      await screen.findByRole('button', { name: W.STOP_REMINDERS }),
    ).toBeTruthy()
    expect(screen.queryByText(W.INSTALL)).toBeNull()
    expect(screen.queryByText(W.NOT_YET)).toBeNull()
  })

  it('offers reminders only once signed up, off an iPhone', async () => {
    fakePush()
    render(<VolunteerPage />)
    await screen.findByLabelText(W.FIRST_NAME)
    await waitFor(() =>
      expect(sent.some((call) => call.path === PushPath.KEY)).toBe(true),
    )
    expect(screen.queryByRole('region', { name: W.REMIND_ME })).toBeNull()
  })
})

/** Fills step 1 as Sarah and joins the list. */
async function join(user: ReturnType<typeof userEvent.setup>) {
  await user.type(await screen.findByLabelText('First name'), 'Sarah')
  await user.type(screen.getByLabelText('Last name'), 'Mitchell')
  await user.type(screen.getByLabelText(/Mobile number/), '(205) 555-0142')
  await user.type(screen.getByLabelText(/^Email/), 'sarah@example.com')
  await user.selectOptions(
    screen.getByLabelText(/^Home track/),
    'Oak Mountain BMX, Pelham',
  )
  await user.type(screen.getByLabelText(W.ZIP), '35124')
  await user.click(screen.getByRole('button', { name: W.JOIN }))
  await screen.findByRole('heading', { name: W.PICK_TITLE })
  // What to do, said plainly (user, 2027-01-01: "it's just not clear what
  // you're trying to do").
  expect(screen.getByText(`${W.onList('Sarah')} ${W.PICK_INTRO}`)).toBeTruthy()
}

const crewPosts = () => sent.filter((call) => call.path === MY_CREW_PATH)

describe('the volunteer page: the form first, then the races (user, 2026-12-31)', () => {
  it("says it's signed up from the Home Screen app, once there", async () => {
    fakePush({ standalone: true })
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await join(user)
    expect(crewPosts()[0].body).toMatchObject({ inApp: true })
  })

  it('asks who you are first, and joining puts you on the list with no races', async () => {
    const user = userEvent.setup()
    render(<VolunteerPage />)
    // Two steps where the phone can't get reminders (no step 3).
    expect(await screen.findByText(W.step(1, 2))).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: W.TITLE })).toBeInTheDocument()
    // "It really needs to focus on the form": no races on step 1.
    expect(screen.queryByRole('button', { name: /March 6/ })).toBeNull()
    expect(screen.getByLabelText(/^Email/)).toBeRequired()
    // The site's check decides, not the browser's, which refuses
    // "josé@…"; phones still show the email keyboard.
    expect(screen.getByLabelText(/^Email/)).toHaveAttribute('type', 'text')
    expect(screen.getByLabelText(/^Email/)).toHaveAttribute(
      'inputmode',
      'email',
    )
    await user.click(screen.getByRole('button', { name: 'Finish line' }))
    await join(user)
    expect(crewPosts()[0].body).toEqual({
      firstName: 'Sarah',
      lastName: 'Mitchell',
      phone: '(205) 555-0142',
      email: 'sarah@example.com',
      likes: [Job.FINISH],
      races: [],
      homeTrack: HomeTrack.OAK_MOUNTAIN,
      zip: '35124',
      // Where it's made, for staff (user, 2027-01-01).
      inApp: false,
    })
    expect(screen.getByText(W.step(2, 2))).toBeInTheDocument()
    const key = localStorage.getItem(VOLUNTEER_KEY)
    expect(key).toMatch(/^[A-Za-z0-9_-]{43}$/)
    // Every call to the volunteer routes says which phone it is.
    const crewCalls = sent.filter((call) => call.path.startsWith(CREW_PATH))
    expect(crewCalls.length).toBeGreaterThan(1)
    expect(
      crewCalls.every((call) => call.headers.get(VOLUNTEER_HEADER) === key),
    ).toBe(true)
    expect(sent[0].path).toBe(CREW_PATH)
  })

  it('shows the races a month at a time, each with its help and lead, and saves the picks', async () => {
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await join(user)
    expect(
      screen.getByRole('heading', { name: 'March 2027' }),
    ).toBeInTheDocument()
    expect(
      await raceButton(
        /Saturday, March 6, Local race, Runs well, Race lead: Chris T./,
      ),
    ).toHaveAttribute('aria-pressed', 'false')
    expect(
      screen.getByRole('button', {
        name: /March 13, Local race, Needs a race lead, No race lead yet/,
      }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /April 3/ })).toBeNull()
    expect(screen.getByRole('button', { name: W.PREV_MONTH })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /March 6/ }))
    expect(screen.getByText(W.pickedCount(1, 'March 2027', 1))).toBeTruthy()
    await user.click(screen.getByRole('button', { name: W.NEXT_MONTH }))
    await user.click(
      screen.getByRole('button', {
        name: /April 3, Gold Cup, Needs 2 more to run/,
      }),
    )
    expect(screen.getByText(W.pickedCount(1, 'April 2027', 2))).toBeTruthy()
    await user.click(screen.getByRole('button', { name: W.NEXT_MONTH }))
    expect(screen.getByRole('button', { name: /May 1/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: W.NEXT_MONTH })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: W.PREV_MONTH }))
    // A month left and come back to keeps what was tapped.
    expect(screen.getByRole('button', { name: /April 3/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(screen.getByRole('button', { name: W.savePicks(2) }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      "You're helping at 2 races. Thank you!",
    )
    expect(crewPosts().at(-1)?.body).toMatchObject({
      email: 'sarah@example.com',
      races: ['2027-03-06', '2027-04-03'],
    })
    const helping = screen.getByRole('region', { name: W.HELPING })
    expect(within(helping).getByText('Gold Cup')).toBeInTheDocument()
    expect(within(helping).getAllByRole('listitem')).toHaveLength(2)
  })

  it('lets a new volunteer skip the races, staying on the list', async () => {
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await join(user)
    await user.click(screen.getByRole('button', { name: /March 6/ }))
    await user.click(screen.getByRole('button', { name: W.SKIP }))
    expect(
      await screen.findByRole('heading', { name: W.welcome('Sarah') }),
    ).toBeInTheDocument()
    expect(screen.getByText(W.NO_PICKS)).toBeInTheDocument()
    expect(crewPosts()).toHaveLength(1)
    // Picking again starts from what was saved: nothing.
    await user.click(screen.getByRole('button', { name: W.PICK_RACES }))
    expect(screen.getByRole('button', { name: /March 6/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.queryByText(/^Step 2 of/)).toBeNull()
    expect(screen.getByRole('button', { name: W.BACK })).toBeInTheDocument()
  })

  it('keeps every race and job tapped, however quick the taps', async () => {
    const user = userEvent.setup()
    render(<VolunteerPage />)
    const finish = await screen.findByRole('button', { name: 'Finish line' })
    const corner = screen.getByRole('button', { name: 'Corner worker' })
    act(() => {
      finish.click()
      corner.click()
    })
    expect(finish).toHaveAttribute('aria-pressed', 'true')
    expect(corner).toHaveAttribute('aria-pressed', 'true')
    await join(user)
    const march6 = screen.getByRole('button', { name: /March 6/ })
    const march13 = screen.getByRole('button', { name: /March 13/ })
    act(() => {
      march6.click()
      march13.click()
    })
    expect(march6).toHaveAttribute('aria-pressed', 'true')
    expect(march13).toHaveAttribute('aria-pressed', 'true')
  })

  // To tell a volunteer from someone with no tie to the track (user,
  // 2027-01-02).
  it('asks a new volunteer their home track and zip', async () => {
    render(<VolunteerPage />)
    const track = await screen.findByLabelText(/^Home track/)
    expect(track).toBeRequired()
    expect(
      within(track)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual([W.PICK_HOME_TRACK, ...HOME_TRACKS.map((home) => home.name)])
    const zip = screen.getByLabelText(W.ZIP)
    expect(zip).toBeRequired()
    expect(zip).toHaveAttribute('inputmode', 'numeric')
    expect(zip).toHaveAttribute('autocomplete', 'postal-code')
  })

  it("shows a volunteer's home track and zip to change, or none yet", async () => {
    season = { ...season, mine: SARAH }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await user.click(
      await screen.findByRole('button', { name: W.CHANGE_DETAILS }),
    )
    expect(screen.getByLabelText(/^Home track/)).toHaveValue(
      HomeTrack.OAK_MOUNTAIN,
    )
    expect(screen.getByLabelText(W.ZIP)).toHaveValue('35124')
  })

  it('asks nothing about showing a name, and says who sees it (user, 2026-12-31: "Quit referring to families")', async () => {
    render(<VolunteerPage />)
    await screen.findByLabelText('First name')
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.queryByText(/famil/i)).toBeNull()
    expect(screen.getByText(W.WHO_SEES)).toBeInTheDocument()
    expect(W.WHO_SEES).toBe(
      'Only track staff and race leads see your name, number, email and zip.',
    )
    expect(screen.getByText(W.PHONE_WHY)).toBeInTheDocument()
  })

  it('says nothing about age on the sign-up (user, 2026-12-31: "This text needs to go")', async () => {
    render(<VolunteerPage />)
    expect(await screen.findByLabelText('First name')).toBeInTheDocument()
    expect(screen.queryByText(/18 or older|teenager/)).toBeNull()
  })

  it('shows a returning volunteer their details and races, to confirm or change', async () => {
    season = { ...season, mine: SARAH }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    expect(
      await screen.findByRole('heading', { name: W.welcome('Sarah') }),
    ).toBeInTheDocument()
    const details = screen.getByRole('region', { name: W.DETAILS })
    for (const shown of [
      'Sarah Mitchell',
      '(205) 555-0142',
      'sarah@example.com',
    ]) {
      expect(within(details).getByText(shown)).toBeInTheDocument()
    }
    expect(within(details).queryByText(/famil|Sarah M\./i)).toBeNull()
    const helping = screen.getByRole('region', { name: W.HELPING })
    expect(within(helping).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.queryByLabelText('First name')).toBeNull()
    await user.click(screen.getByRole('button', { name: W.CHANGE_DETAILS }))
    expect(screen.getByLabelText(/^Email/)).toHaveValue('sarah@example.com')
    expect(screen.getByRole('button', { name: 'Finish line' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.clear(screen.getByLabelText(/^Email/))
    await user.type(screen.getByLabelText(/^Email/), 'sarah@example.org')
    await user.click(screen.getByRole('button', { name: W.SAVE_DETAILS }))
    expect(await screen.findByRole('status')).toHaveTextContent(W.DETAILS_SAVED)
    // Changing your details keeps your races, and says which the page had,
    // so a race staff changed since stays as they left it.
    expect(crewPosts().at(-1)?.body).toMatchObject({
      email: 'sarah@example.org',
      races: ['2027-03-13'],
      had: ['2027-03-13'],
    })
    expect(screen.getByText('sarah@example.org')).toBeInTheDocument()
  })

  it('puts the details back as they were on Back', async () => {
    season = { ...season, mine: SARAH }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await user.click(
      await screen.findByRole('button', { name: W.CHANGE_DETAILS }),
    )
    await user.clear(screen.getByLabelText('First name'))
    await user.type(screen.getByLabelText('First name'), 'Mickey')
    await user.click(screen.getByRole('button', { name: W.BACK }))
    expect(crewPosts()).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: W.CHANGE_DETAILS }))
    expect(screen.getByLabelText('First name')).toHaveValue('Sarah')
  })

  it('asks a volunteer who signed up before email was asked for one, before races', async () => {
    season = { ...season, mine: { ...SARAH, email: null } }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    const details = await screen.findByRole('region', { name: W.DETAILS })
    expect(within(details).getByText(W.NONE_YET)).toBeInTheDocument()
    expect(within(details).getByText(W.ADD_EMAIL)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: W.PICK_RACES }))
    expect(screen.getByLabelText(/^Email/)).toHaveValue('')
    expect(screen.queryByRole('button', { name: /March 13/ })).toBeNull()
    // Email added, they go on to the races they came for.
    await user.type(screen.getByLabelText(/^Email/), 'sarah@example.com')
    await user.click(screen.getByRole('button', { name: W.SAVE_DETAILS }))
    expect(
      await screen.findByRole('button', { name: /March 13/ }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('status')).toHaveTextContent(W.DETAILS_SAVED)
    expect(crewPosts().at(-1)?.body).toMatchObject({
      email: 'sarah@example.com',
      races: ['2027-03-13'],
    })
  })

  // Those who signed up before it was asked (user, 2027-01-02).
  it('asks a volunteer who signed up before home track was asked for it, before races', async () => {
    season = { ...season, mine: { ...SARAH, homeTrack: null, zip: null } }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    const details = await screen.findByRole('region', { name: W.DETAILS })
    expect(within(details).getByText(W.ADD_HOME)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: W.PICK_RACES }))
    expect(screen.getByLabelText(/^Home track/)).toHaveValue('')
    await user.selectOptions(
      screen.getByLabelText(/^Home track/),
      HomeTrack.FOUNTAIN_CITY,
    )
    await user.type(screen.getByLabelText(W.ZIP), '36067')
    await user.click(screen.getByRole('button', { name: W.SAVE_DETAILS }))
    expect(
      await screen.findByRole('button', { name: /March 13/ }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(crewPosts().at(-1)?.body).toMatchObject({
      homeTrack: HomeTrack.FOUNTAIN_CITY,
      zip: '36067',
    })
  })

  it('shows the home track and zip in your details', async () => {
    season = { ...season, mine: SARAH }
    render(<VolunteerPage />)
    const details = await screen.findByRole('region', { name: W.DETAILS })
    expect(
      within(details).getByText(W.home('Oak Mountain BMX', '35124')),
    ).toBeInTheDocument()
    expect(within(details).queryByText(W.ADD_HOME)).toBeNull()
    expect(
      screen.getByRole('button', { name: W.CHANGE_DETAILS }),
    ).toBeInTheDocument()
  })

  it('goes back to your page after "Add my email", even after heading for races first', async () => {
    season = { ...season, mine: { ...SARAH, email: null } }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await user.click(await screen.findByRole('button', { name: W.PICK_RACES }))
    await user.click(screen.getByRole('button', { name: W.BACK }))
    await user.click(screen.getByRole('button', { name: W.ADD_MY_EMAIL }))
    await user.type(screen.getByLabelText(/^Email/), 'sarah@example.com')
    await user.click(screen.getByRole('button', { name: W.SAVE_DETAILS }))
    expect(await screen.findByRole('status')).toHaveTextContent(W.DETAILS_SAVED)
    expect(screen.queryByRole('button', { name: /^Save my/ })).toBeNull()
  })

  it('says when no races are on yet, with nothing to count or save', async () => {
    season = { ...season, races: [] }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await join(user)
    expect(screen.getByText(W.NO_RACES)).toBeInTheDocument()
    expect(screen.queryByText(/picked in/)).toBeNull()
    expect(screen.queryByRole('button', { name: /^Save my/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: W.SKIP }))
    expect(
      await screen.findByRole('heading', { name: W.welcome('Sarah') }),
    ).toBeInTheDocument()
  })

  it("remembers on this phone whether it's signed up, for the front page's star", async () => {
    const user = userEvent.setup()
    render(<VolunteerPage />)
    expect(await screen.findByText(/^Step 1 of/)).toBeInTheDocument()
    expect(isSignedUp()).toBe(false)
    await join(user)
    expect(isSignedUp()).toBe(true)
  })

  it('remembers a volunteer already on the list, and forgets one who leaves', async () => {
    season = { ...season, mine: SARAH }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await user.click(
      await screen.findByRole('button', {
        name: 'Take me off the volunteer list',
      }),
    )
    expect(isSignedUp()).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Take me off' }))
    expect(await screen.findByRole('status')).toHaveTextContent(W.LEFT)
    expect(isSignedUp()).toBe(false)
  })

  it('takes a volunteer off the list, once they say so', async () => {
    season = { ...season, mine: SARAH }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await user.click(
      await screen.findByRole('button', {
        name: 'Take me off the volunteer list',
      }),
    )
    await user.click(screen.getByRole('button', { name: 'Keep me on' }))
    expect(sent.some((call) => call.path === MY_CREW_PATH)).toBe(false)
    await user.click(
      screen.getByRole('button', { name: 'Take me off the volunteer list' }),
    )
    await user.click(screen.getByRole('button', { name: 'Take me off' }))
    expect(await screen.findByRole('status')).toHaveTextContent(W.LEFT)
    expect(
      sent.filter((call) => call.path.startsWith(CREW_PATH)).at(-1),
    ).toMatchObject({ path: MY_CREW_PATH })
    expect(screen.getByLabelText('First name')).toHaveValue('')
    expect(screen.getByLabelText(/^Email/)).toHaveValue('')
    expect(screen.getByText(/^Step 1 of/)).toBeInTheDocument()
  })

  it('says what went wrong, and keeps what was typed', async () => {
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await user.type(await screen.findByLabelText('First name'), 'Sarah')
    await user.type(screen.getByLabelText('Last name'), 'Mitchell')
    await user.type(screen.getByLabelText(/Mobile number/), '555')
    await user.type(screen.getByLabelText(/^Email/), 'sarah@example.com')
    await user.selectOptions(
      screen.getByLabelText(/^Home track/),
      HomeTrack.OAK_MOUNTAIN,
    )
    await user.type(screen.getByLabelText(W.ZIP), '35124')
    await user.click(screen.getByRole('button', { name: W.JOIN }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Give a mobile number with its area code.',
    )
    expect(screen.getByLabelText('First name')).toHaveValue('Sarah')
    expect(screen.queryByText(/^Step 2 of/)).toBeNull()
  })

  it("waits for the bot check's answer before a new volunteer can send", async () => {
    season = { ...season, check: 'site-key' }
    render(<VolunteerPage />)
    const form = (await screen.findByLabelText('First name')).closest('form')!
    expect(
      within(form).getByRole('button', { name: 'One moment…' }),
    ).toBeDisabled()
  })

  it('says when the bot check fails, and tries it again on a tap', async () => {
    type Options = {
      callback: (token: string) => void
      'error-callback': () => void
    }
    let options: Options | null = null
    const reset = vi.fn()
    vi.stubGlobal('turnstile', {
      render: (_: HTMLElement, given: Options) => {
        options = given
        return 'widget-1'
      },
      reset,
      remove: vi.fn(),
    })
    season = { ...season, check: 'site-key' }
    render(<VolunteerPage />)
    await screen.findByLabelText('First name')
    await waitFor(() => expect(options).not.toBeNull())
    act(() => options!['error-callback']())
    expect(screen.getByRole('alert')).toHaveTextContent(
      "The check that you're a person didn't load.",
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Try the check again' }),
    )
    expect(reset).toHaveBeenCalledWith('widget-1')
    expect(screen.queryByRole('alert')).toBeNull()
    act(() => options!.callback('token-1'))
    expect(screen.getByRole('button', { name: W.JOIN })).toBeEnabled()
    // The check retries by itself too: an answer clears the error.
    act(() => options!['error-callback']())
    expect(screen.getByRole('alert')).toBeInTheDocument()
    act(() => options!.callback('token-2'))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it("offers to load the bot check again when it can't load at all", async () => {
    const scripts = () =>
      [...document.head.querySelectorAll('script')].filter((script) =>
        script.src.includes('challenges.cloudflare.com'),
      )
    season = { ...season, check: 'site-key' }
    render(<VolunteerPage />)
    await screen.findByLabelText('First name')
    await waitFor(() => expect(scripts().length).toBeGreaterThan(0))
    const failed = scripts().at(-1)!
    await act(async () => {
      failed.dispatchEvent(new Event('error'))
    })
    expect(failed.isConnected).toBe(false)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "The check that you're a person didn't load.",
    )
    expect(
      screen.getByRole('button', { name: 'Waiting for the check' }),
    ).toBeDisabled()
    await userEvent.click(
      screen.getByRole('button', { name: 'Try the check again' }),
    )
    expect(scripts().at(-1)).not.toBe(failed)
    expect(scripts().at(-1)!.isConnected).toBe(true)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('gives up on a bot check that never loads, and offers to try again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      season = { ...season, check: 'site-key' }
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
      render(<VolunteerPage />)
      await screen.findByLabelText('First name')
      // The check starts loading, and its wait with it, once the form shows.
      await waitFor(() =>
        expect(
          [...document.head.querySelectorAll('script')].at(-1)?.src,
        ).toContain('challenges.cloudflare.com'),
      )
      expect(screen.queryByRole('alert')).toBeNull()
      const stuck = [...document.head.querySelectorAll('script')].at(-1)!
      await act(async () => vi.advanceTimersByTime(CHECK_WAIT_MS))
      expect(screen.getByRole('alert')).toHaveTextContent(
        "The check that you're a person didn't load.",
      )
      // The stuck request is dropped, and trying again asks afresh.
      expect(stuck.isConnected).toBe(false)
      await user.click(
        screen.getByRole('button', { name: 'Try the check again' }),
      )
      const again = [...document.head.querySelectorAll('script')].at(-1)!
      expect(again).not.toBe(stuck)
      expect(again.src).toContain('challenges.cloudflare.com')
    } finally {
      vi.useRealTimers()
    }
  })

  it('asks a volunteer who left and comes back to pass the check again', async () => {
    type Options = { callback: (token: string) => void }
    let options: Options | null = null
    vi.stubGlobal('turnstile', {
      render: (_: HTMLElement, given: Options) => {
        options = given
        return 'widget-1'
      },
      reset: vi.fn(),
      remove: vi.fn(),
    })
    season = { ...season, check: 'site-key' }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await screen.findByLabelText('First name')
    await waitFor(() => expect(options).not.toBeNull())
    act(() => options!.callback('token-1'))
    await join(user)
    expect(crewPosts()[0].body).toMatchObject({ check: 'token-1' })
    await user.click(screen.getByRole('button', { name: W.SKIP }))
    await user.click(
      await screen.findByRole('button', {
        name: 'Take me off the volunteer list',
      }),
    )
    await user.click(screen.getByRole('button', { name: 'Take me off' }))
    await screen.findByText(/You're off the list/)
    expect(screen.getByRole('button', { name: 'One moment…' })).toBeDisabled()
  })
})

/** After "and", so it follows: the node comes later in the page. */
const follows = (first: Node, then: Node) =>
  Boolean(
    first.compareDocumentPosition(then) & Node.DOCUMENT_POSITION_FOLLOWING,
  )

describe('the sign-up after a QR scan (user, 2027-01-01)', () => {
  let stop = () => {}
  beforeEach(() => {
    pushKey = PUSH_KEY
    stop = listenForInstall()
  })
  afterEach(() => stop())

  // "The fields are too far apart, and so they need to be put together";
  // then "They need to be stacked closely" (user, 2027-01-02): each note
  // on its label's line, above its box.
  it('keeps the form together: each note beside its label, who sees it under the button', async () => {
    render(<VolunteerPage />)
    const phone = await screen.findByLabelText(/Mobile number/)
    expect(follows(screen.getByText(W.PHONE_WHY), phone)).toBe(true)
    expect(
      follows(screen.getByText(W.EMAIL_WHY), screen.getByLabelText(/^Email/)),
    ).toBe(true)
    expect(
      follows(
        screen.getByText(W.HOME_TRACK_WHY),
        screen.getByLabelText(/^Home track/),
      ),
    ).toBe(true)
    expect(
      follows(
        screen.getByRole('button', { name: W.JOIN }),
        screen.getByText(W.WHO_SEES),
      ),
    ).toBe(true)
  })

  it('says on each race what a tap does', async () => {
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await join(user)
    const row = screen.getByRole('button', { name: /March 6/ })
    expect(within(row).getByText(W.TAP_TO_HELP)).toBeTruthy()
    await user.click(row)
    expect(within(row).getByText(W.YOU_HELP)).toBeTruthy()
    expect(within(row).queryByText(W.TAP_TO_HELP)).toBeNull()
    expect(screen.getByRole('button', { name: W.savePicks(1) })).toBeTruthy()
  })

  // "I really want the user to be prompted to install the app."
  it('offers an iPhone in Safari the app as step 3, once the races are saved', async () => {
    fakePush({ userAgent: IPHONE })
    const user = userEvent.setup()
    render(<VolunteerPage />)
    expect(await screen.findByText(W.step(1, 3))).toBeInTheDocument()
    await join(user)
    expect(screen.getByText(W.step(2, 3))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /March 6/ }))
    await user.click(screen.getByRole('button', { name: W.savePicks(1) }))
    expect(
      await screen.findByRole('heading', { name: W.APP_TITLE }),
    ).toBeInTheDocument()
    expect(W.APP_TITLE).toBe('Add a convenient app to your phone')
    expect(screen.getByText(W.step(3, 3))).toBeInTheDocument()
    expect(screen.getByText(W.saved(1))).toBeInTheDocument()
    for (const perk of W.PERKS) expect(screen.getByText(perk)).toBeTruthy()
    expect(
      screen.getByText(AlertsWords.rowSays[SafariBar.SHARE]),
    ).toBeInTheDocument()
    expect(crewPosts().at(-1)?.body).toMatchObject({ races: ['2027-03-06'] })
    await user.click(screen.getByRole('button', { name: W.NOT_NOW }))
    expect(
      await screen.findByRole('heading', { name: W.welcome('Sarah') }),
    ).toBeInTheDocument()
    // Until they have it, the app stays at the top of their page.
    const nudge = screen.getByRole('region', { name: W.NOT_YET })
    expect(within(nudge).getByText(W.NOT_YET_APP)).toBeInTheDocument()
    expect(within(nudge).queryByText(W.NOT_YET_BOTH)).toBeNull()
    expect(
      follows(nudge, screen.getByRole('region', { name: W.DETAILS })),
    ).toBe(true)
    await user.click(within(nudge).getByRole('button', { name: W.SHOW_ME }))
    expect(
      screen.getByRole('heading', { name: W.APP_TITLE }),
    ).toBeInTheDocument()
    expect(screen.queryByText(/^Step /)).toBeNull()
    expect(screen.queryByRole('button', { name: W.NOT_NOW })).toBeNull()
    await user.click(screen.getByRole('button', { name: W.BACK }))
    expect(
      await screen.findByRole('heading', { name: W.welcome('Sarah') }),
    ).toBeInTheDocument()
  })

  it('goes on to step 3 after skipping the races too', async () => {
    fakePush({ userAgent: IPHONE })
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await join(user)
    await user.click(screen.getByRole('button', { name: W.SKIP }))
    expect(
      await screen.findByRole('heading', { name: W.APP_TITLE }),
    ).toBeInTheDocument()
    expect(screen.getByText(W.saved(0))).toBeInTheDocument()
    expect(crewPosts()).toHaveLength(1)
  })

  // On Android, Chrome's own prompt (user, 2027-01-01: "Both phones").
  it("offers Chrome's install and reminders on Android", async () => {
    fakePush({ userAgent: ANDROID })
    const offer = installOffer()
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await join(user)
    await user.click(screen.getByRole('button', { name: W.SKIP }))
    await screen.findByRole('heading', { name: W.APP_TITLE })
    await user.click(screen.getByRole('button', { name: W.ADD_APP }))
    expect(offer.prompt).toHaveBeenCalledOnce()
    expect(await screen.findByText(W.APP_ADDED)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: W.ADD_APP })).toBeNull()
    await user.click(screen.getByRole('button', { name: W.REMIND_ME }))
    expect(await screen.findByText(W.REMINDERS_ON)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: W.DONE }))
    expect(
      await screen.findByRole('heading', { name: W.welcome('Sarah') }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: W.NOT_YET })).toBeNull()
    // On or off, reminders stay at the top of their page, where they tap.
    expect(
      follows(
        screen.getByText(W.REMINDERS_ON),
        screen.getByRole('region', { name: W.DETAILS }),
      ),
    ).toBe(true)
  })

  it('keeps step 3 as it was when they turn on reminders first', async () => {
    fakePush({ userAgent: ANDROID })
    installOffer()
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await join(user)
    await user.click(screen.getByRole('button', { name: W.SKIP }))
    await screen.findByRole('heading', { name: W.APP_TITLE })
    await user.click(screen.getByRole('button', { name: W.REMIND_ME }))
    expect(await screen.findByText(W.REMINDERS_ON)).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: W.APP_TITLE }),
    ).toBeInTheDocument()
    expect(screen.getByText(W.PERKS[0])).toBeInTheDocument()
    expect(screen.getByRole('button', { name: W.ADD_APP })).toBeTruthy()
  })

  it('sends a returning volunteer back to their page, not step 3', async () => {
    fakePush({ userAgent: IPHONE })
    season = { ...season, mine: SARAH }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await user.click(await screen.findByRole('button', { name: W.PICK_RACES }))
    await user.click(screen.getByRole('button', { name: /March 6/ }))
    await user.click(screen.getByRole('button', { name: /^Save my/ }))
    expect(
      await screen.findByRole('heading', { name: W.welcome('Sarah') }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: W.APP_TITLE })).toBeNull()
    expect(screen.queryByText(/^Step /)).toBeNull()
  })

  // Chrome gets reminders without the app, so the page doesn't say it needs
  // one (review, 2027-01-01).
  it('tells Android the app is handy, not that reminders need it', async () => {
    fakePush({ userAgent: ANDROID })
    installOffer()
    season = { ...season, mine: SARAH }
    render(<VolunteerPage />)
    const nudge = await screen.findByRole('region', { name: W.NOT_YET })
    expect(within(nudge).getByText(W.NOT_YET_BOTH)).toBeInTheDocument()
    expect(within(nudge).queryByText(W.NOT_YET_APP)).toBeNull()
  })

  // A tap on their page changes the card, never swaps it for the box
  // (review, 2027-01-01).
  it('keeps the reminders card in place when they stop reminders', async () => {
    fakePush({ userAgent: ANDROID })
    installOffer()
    season = { ...season, mine: SARAH }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    const nudge = await screen.findByRole('region', { name: W.NOT_YET })
    await user.click(within(nudge).getByRole('button', { name: W.SHOW_ME }))
    await user.click(screen.getByRole('button', { name: W.REMIND_ME }))
    expect(await screen.findByText(W.REMINDERS_ON)).toBeInTheDocument()
    // What the page said to do is done: it doesn't ask again.
    expect(screen.queryByText(W.NOT_YET_BOTH)).toBeNull()
    await user.click(screen.getByRole('button', { name: W.BACK }))
    await user.click(
      await screen.findByRole('button', { name: W.STOP_REMINDERS }),
    )
    expect(await screen.findByText(W.REMINDERS_OFF)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: W.NOT_YET })).toBeNull()
  })

  // The line under the heading asks only for what the page can still do
  // (review, 2027-01-01).
  it.each([
    ["they turn down Chrome's prompt", 'granted', W.ADD_APP],
    ['the phone blocks alerts', 'denied', W.REMIND_ME],
  ] as const)('stops asking for the app once %s', async (_, answer, tap) => {
    fakePush({ userAgent: ANDROID, answer })
    installOffer('dismissed')
    season = { ...season, mine: SARAH }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    const nudge = await screen.findByRole('region', { name: W.NOT_YET })
    await user.click(within(nudge).getByRole('button', { name: W.SHOW_ME }))
    expect(screen.getByText(W.NOT_YET_BOTH)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: tap }))
    await waitFor(() => expect(screen.queryByText(W.NOT_YET_BOTH)).toBeNull())
  })

  it("doesn't swap the card for the box when Chrome offers the app late", async () => {
    fakePush({ userAgent: ANDROID })
    season = { ...season, mine: SARAH }
    render(<VolunteerPage />)
    expect(
      await screen.findByRole('button', { name: W.REMIND_ME }),
    ).toBeInTheDocument()
    act(() => {
      installOffer()
    })
    expect(
      screen.getByRole('button', { name: W.REMIND_ME }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: W.NOT_YET })).toBeNull()
  })

  it("offers no app where the phone can't get reminders anyway", async () => {
    fakePush({ userAgent: ANDROID, permission: 'denied' })
    installOffer()
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await join(user)
    await user.click(screen.getByRole('button', { name: W.SKIP }))
    expect(
      await screen.findByRole('heading', { name: W.welcome('Sarah') }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: W.NOT_YET })).toBeNull()
    expect(screen.queryByRole('button', { name: W.ADD_APP })).toBeNull()
  })

  it('keeps the app at the top of an Android page until reminders are on', async () => {
    fakePush({ userAgent: ANDROID })
    installOffer()
    season = { ...season, mine: SARAH }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    const nudge = await screen.findByRole('region', { name: W.NOT_YET })
    await user.click(within(nudge).getByRole('button', { name: W.SHOW_ME }))
    expect(screen.getByRole('button', { name: W.ADD_APP })).toBeTruthy()
  })

  it('asks only for reminders where there is no app to add', async () => {
    fakePush()
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await join(user)
    await user.click(screen.getByRole('button', { name: W.SKIP }))
    expect(
      await screen.findByRole('heading', { name: W.REMIND_TITLE }),
    ).toBeInTheDocument()
    expect(screen.getByText(W.step(3, 3))).toBeInTheDocument()
    expect(screen.queryByText(W.PERKS[1])).toBeNull()
    expect(screen.getByRole('button', { name: W.REMIND_ME })).toBeTruthy()
    expect(screen.queryByRole('button', { name: W.ADD_APP })).toBeNull()
  })

  it('skips step 3 where the phone has nothing to turn on', async () => {
    pushKey = null
    fakePush()
    const user = userEvent.setup()
    render(<VolunteerPage />)
    expect(await screen.findByText(W.step(1, 2))).toBeInTheDocument()
    await join(user)
    expect(screen.getByText(W.step(2, 2))).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: W.SKIP }))
    expect(
      await screen.findByRole('heading', { name: W.welcome('Sarah') }),
    ).toBeInTheDocument()
  })
})
