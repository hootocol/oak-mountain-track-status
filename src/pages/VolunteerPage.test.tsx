// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CREW_PATH,
  CrewLevel,
  Job,
  MY_CREW_PATH,
  MY_REMINDERS_PATH,
  VOLUNTEER_HEADER,
  type CrewRace,
  type CrewSeason,
  type SignUp,
} from '../../shared/crew'
import { VOLUNTEER_KEY } from '../volunteerKey'
import { CHECK_WAIT_MS } from '../humanCheck'
import { VolunteerPage } from './VolunteerPage'
import { VolunteerWords as W } from './volunteerWords'
import { PushPath } from '../../shared/alerts'
import { AlertsWords } from '../components/alertsWords'
import { PUSH_KEY } from '../test/fakeApi'
import { FAKE_ENDPOINT, FAKE_KEYS, fakePush } from '../test/fakePush'

const race = (date: string, more: Partial<CrewRace> = {}): CrewRace => ({
  date,
  name: null,
  registration: '12:00',
  lead: 'Chris T.',
  crew: [],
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
  showName: true,
  likes: [Job.FINISH],
  races: ['2027-03-13'],
}

let season: CrewSeason
let sent: { path: string; headers: Headers; body: unknown }[]
/** The site's alert key; null while alerts aren't set up. */
let pushKey: string | null
/** The site answers a change of reminders without making it. */
let stuck: boolean

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'

beforeEach(() => {
  season = { check: null, races: RACES, mine: null, reminders: false }
  sent = []
  pushKey = null
  stuck = false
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
})

const raceButton = (name: RegExp) => screen.findByRole('button', { name })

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

  it('keeps what they were typing when reminders turn on', async () => {
    fakePush()
    season = { ...season, mine: SARAH }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    const first = await screen.findByLabelText(W.FIRST_NAME)
    await user.clear(first)
    await user.type(first, 'Sara')
    await user.click(await screen.findByRole('button', { name: W.REMIND_ME }))
    await screen.findByText(W.REMINDERS_ON)
    expect(screen.getByLabelText(W.FIRST_NAME)).toHaveValue('Sara')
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

  it('tells an iPhone in Safari to sign up from the Home Screen first', async () => {
    fakePush({ userAgent: IPHONE })
    render(<VolunteerPage />)
    expect(await screen.findByText(W.INSTALL_FIRST)).toBeTruthy()
    expect(
      screen.getByText(new RegExp(`${W.INSTALL_FIRST_THERE}\\.$`)),
    ).toBeTruthy()
    // Not a reason to stop them signing up here.
    expect(
      screen.getByRole('button', { name: /Saturday, March 6/ }),
    ).toBeTruthy()
  })

  it("tells an iPhone that's signed up in Safari how to get reminders", async () => {
    fakePush({ userAgent: IPHONE })
    season = { ...season, mine: SARAH }
    render(<VolunteerPage />)
    expect(await screen.findByText(W.INSTALL_SIGNED_UP)).toBeTruthy()
    expect(screen.queryByRole('button', { name: W.REMIND_ME })).toBeNull()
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
    await screen.findByLabelText(W.FIRST_NAME)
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
    expect(screen.queryByText(W.INSTALL_SIGNED_UP)).toBeNull()
  })

  it('lets an iPhone in Safari stop reminders that are on', async () => {
    fakePush({ userAgent: IPHONE })
    season = { ...season, mine: SARAH, reminders: true }
    render(<VolunteerPage />)
    expect(
      await screen.findByRole('button', { name: W.STOP_REMINDERS }),
    ).toBeTruthy()
    expect(screen.queryByText(W.INSTALL_SIGNED_UP)).toBeNull()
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

describe('the season sign-up (PLAN item 19)', () => {
  it("lists the season's races month by month, each with its help and lead", async () => {
    render(<VolunteerPage />)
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
    expect(
      screen.getByRole('button', {
        name: /April 3, Gold Cup, Needs 2 more to run/,
      }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /May 1/ })).toBeNull()
    await userEvent.click(
      screen.getByRole('button', { name: 'Show the rest of the season' }),
    )
    expect(screen.getByRole('button', { name: /May 1/ })).toBeInTheDocument()
  })

  it('signs up for the races tapped, with the phone kept as who you are', async () => {
    const user = userEvent.setup()
    render(<VolunteerPage />)
    const submit = await screen.findByRole('button', {
      name: 'Tap a race first',
    })
    expect(submit).toBeDisabled()
    await user.click(await raceButton(/March 6/))
    await user.click(screen.getByRole('button', { name: /April 3/ }))
    expect(screen.getByRole('button', { name: /March 6/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.type(screen.getByLabelText('First name'), 'Sarah')
    await user.type(screen.getByLabelText('Last name'), 'Mitchell')
    expect(screen.getByText('Sarah M.')).toBeInTheDocument()
    expect(screen.getByText(/Families see you as/)).toHaveTextContent(
      'Families see you as Sarah M. Track staff see your full name, never families.',
    )
    await user.click(screen.getByRole('button', { name: 'Finish line' }))
    await user.type(screen.getByLabelText(/Mobile number/), '(205) 555-0142')
    await user.click(screen.getByRole('button', { name: 'Help at 2 races' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      "You're helping at 2 races. Thank you!",
    )
    const signUp = sent.find((call) => call.path === MY_CREW_PATH)!
    expect(signUp.body).toEqual({
      firstName: 'Sarah',
      lastName: 'Mitchell',
      phone: '(205) 555-0142',
      showName: true,
      likes: [Job.FINISH],
      races: ['2027-03-06', '2027-04-03'],
    })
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

  it('keeps every race and job tapped, however quick the taps', async () => {
    render(<VolunteerPage />)
    const march6 = await raceButton(/March 6/)
    const april3 = screen.getByRole('button', { name: /April 3/ })
    const finish = screen.getByRole('button', { name: 'Finish line' })
    const corner = screen.getByRole('button', { name: 'Corner worker' })
    act(() => {
      march6.click()
      april3.click()
      finish.click()
      corner.click()
    })
    for (const tapped of [march6, april3, finish, corner]) {
      expect(tapped).toHaveAttribute('aria-pressed', 'true')
    }
  })

  it('shows a hidden name as "a volunteer", and no made-up initial', async () => {
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await user.type(await screen.findByLabelText('First name'), 'Sarah')
    const preview = screen.getByText(/Families see you as/)
    expect(preview).toHaveTextContent('Families see you as Sarah. Track staff')
    await user.click(screen.getByLabelText('Show my name on the race page'))
    expect(preview).toHaveTextContent(
      'Families see you as a volunteer. Track staff',
    )
  })

  it('shows a returning phone its own sign-up, to change', async () => {
    season = { ...season, mine: SARAH }
    const user = userEvent.setup()
    render(<VolunteerPage />)
    expect(await raceButton(/March 13/)).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('First name')).toHaveValue('Sarah')
    expect(screen.getByLabelText(/Mobile number/)).toHaveValue('(205) 555-0142')
    expect(screen.getByRole('button', { name: 'Finish line' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(screen.getByRole('button', { name: /March 13/ }))
    await user.click(screen.getByRole('button', { name: 'Save my races' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      "You're off every race.",
    )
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
    expect(await screen.findByRole('status')).toHaveTextContent(
      "You're off the list, and your name and number are deleted.",
    )
    expect(
      sent.filter((call) => call.path.startsWith(CREW_PATH)).at(-1),
    ).toMatchObject({ path: MY_CREW_PATH })
    expect(screen.getByLabelText('First name')).toHaveValue('')
    expect(screen.getByRole('button', { name: /March 13/ })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('says what went wrong, and keeps what was typed', async () => {
    const user = userEvent.setup()
    render(<VolunteerPage />)
    await user.click(await raceButton(/March 6/))
    await user.type(screen.getByLabelText('First name'), 'Sarah')
    await user.type(screen.getByLabelText('Last name'), 'Mitchell')
    await user.type(screen.getByLabelText(/Mobile number/), '555')
    await user.click(screen.getByRole('button', { name: 'Help at 1 race' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Give a mobile number with its area code.',
    )
    expect(screen.getByLabelText('First name')).toHaveValue('Sarah')
  })

  it("waits for the bot check's answer before a new volunteer can send", async () => {
    season = { ...season, check: 'site-key' }
    render(<VolunteerPage />)
    const form = (await screen.findByLabelText('First name')).closest('form')!
    expect(
      within(form).getByRole('button', { name: 'Tap a race first' }),
    ).toBeDisabled()
    await userEvent.click(await raceButton(/March 6/))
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
    await userEvent.click(await raceButton(/March 6/))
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
    expect(screen.getByRole('button', { name: 'Help at 1 race' })).toBeEnabled()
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
    await userEvent.click(await raceButton(/March 6/))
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
      await user.click(await raceButton(/March 6/))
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
    await user.click(await raceButton(/March 6/))
    await user.type(screen.getByLabelText('First name'), 'Sarah')
    await user.type(screen.getByLabelText('Last name'), 'Mitchell')
    await user.type(screen.getByLabelText(/Mobile number/), '2055550142')
    await waitFor(() => expect(options).not.toBeNull())
    act(() => options!.callback('token-1'))
    await user.click(screen.getByRole('button', { name: 'Help at 1 race' }))
    await user.click(
      await screen.findByRole('button', {
        name: 'Take me off the volunteer list',
      }),
    )
    await user.click(screen.getByRole('button', { name: 'Take me off' }))
    await screen.findByText(/You're off the list/)
    await user.click(await raceButton(/March 6/))
    expect(screen.getByRole('button', { name: 'One moment…' })).toBeDisabled()
  })
})
