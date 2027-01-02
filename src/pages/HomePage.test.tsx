// @vitest-environment jsdom
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLINIC_DATES } from '../navigation'
import { RaceState, TrackStatus, ClinicKind } from '../../shared/track'
import { MEMBERSHIP_NOTE, RacePoints } from '../../shared/races'
import { PlannedForecast } from '../../shared/outlook'
import { CornerSky } from '../../shared/skyCorner'
import { Holiday } from '../../shared/holidays'
import { SkyWords } from '../components/skyWords'
import { fakeSite } from '../test/fakeApi'
import { LAST_TRACK_KEY } from '../useTrack'
import { HomePage } from './HomePage'
import { Path } from '../navigation'
import { rememberSignedUp } from '../volunteerKey'
import { newClinic } from '../../shared/clinics'

// 10:00 am at the track on Saturday, December 19, 2026.
const NOW = new Date('2026-12-19T16:00:00Z')
const RACE = {
  practiceStart: '09:00',
  practiceEnd: '10:30',
  clinics: [],
  name: null,
  fee: null,
  points: RacePoints.SINGLE,
  state: RaceState.ON,
  postponedTo: null,
  makeupFor: null,
}
const CLINIC = [newClinic(ClinicKind.CLINIC, '08:00', '09:00')]

beforeEach(() => {
  // A clean phone: no status remembered from another test.
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const status = () => screen.findByRole('region', { name: /track status/i })
/** Waits for the status to say it: it loads, or reloads after Try again. */
const statusSays = (text: string) =>
  waitFor(() =>
    expect(
      screen.getByRole('region', { name: /track status/i }),
    ).toHaveTextContent(text),
  )
/** The buttons offered when the site can't be reached. */
const actions = () =>
  within(screen.getByRole('button', { name: 'Try again' }).parentElement!)

/** The times across the top of race day or practice, one string each. */
async function todaysTimes() {
  const list = await within(await status()).findByRole('list', {
    name: "Today's times",
  })
  return within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent)
}

/** The races in "Races coming up", without the times listed inside each. */
async function racesComingUp() {
  const list = await screen.findByRole('list', { name: 'Races coming up' })
  return [...list.children] as HTMLElement[]
}

describe('the track status', () => {
  it('says the track is open, and when that was set', async () => {
    fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-19T13:42:00Z' },
    })
    render(<HomePage />)
    const region = await status()
    expect(
      await within(region).findByRole('heading', {
        name: /^Track status: ?Open$/,
      }),
    ).toBeInTheDocument()
    // The status says it's today's, right above the word (user, 2026-12-30).
    const day = within(region).getByText('Today · Saturday, Dec 19')
    expect(
      day.compareDocumentPosition(
        within(region).getByRole('heading', { name: /^Track status: ?Open$/ }),
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(region).toHaveTextContent('Status since today at 7:42 am')
    expect(region).toHaveTextContent("It's a great day to spend at the track.")
    expect(region).not.toHaveTextContent('Oak Mountain State Park')
  })

  // Evening at the track is already tomorrow in UTC: the status is still
  // today's at the track (user, 2026-12-30).
  it("dates the status by the track's day, not UTC's, in the evening", async () => {
    vi.setSystemTime(new Date('2026-12-20T03:00:00Z')) // 9 pm Saturday
    fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-19T20:00:00Z' },
    })
    render(<HomePage />)
    const region = await status()
    expect(region).toHaveTextContent('Today · Saturday, Dec 19')
    expect(region).toHaveTextContent('Status since today at 2:00 pm')
  })

  it('says why the track is closed, and to check back', async () => {
    fakeSite({
      status: {
        status: TrackStatus.CLOSED_WET,
        changedAt: '2026-12-18T23:05:00Z',
      },
    })
    render(<HomePage />)
    const region = await status()
    expect(
      await within(region).findByRole('heading', {
        name: /^Track status: ?Closed$/,
      }),
    ).toBeInTheDocument()
    expect(region).toHaveTextContent('Wet track')
    expect(region).toHaveTextContent('Check back later.')
    expect(region).toHaveTextContent('Today · Saturday, Dec 19')
    // Set on an earlier day, it's still today's status (user, 2026-12-30).
    expect(region).toHaveTextContent('Status since yesterday at 5:05 pm')
  })

  it('says when it is closed for track work', async () => {
    fakeSite({
      status: {
        status: TrackStatus.CLOSED_TRACK_WORK,
        changedAt: '2026-12-19T13:42:00Z',
      },
    })
    render(<HomePage />)
    await statusSays('Track work')
  })

  it('makes a race day a race day', async () => {
    fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-01T13:42:00Z' },
      races: [{ date: '2026-12-19', ...RACE }],
    })
    render(<HomePage />)
    const region = await status()
    expect(
      await within(region).findByRole('heading', {
        name: /^Track status: ?Race day!$/,
      }),
    ).toBeInTheDocument()
    expect(await todaysTimes()).toEqual([
      '9:00 amPractice & registrationUntil 10:30 am',
      '10:30 amRacingRight after practice',
    ])
    expect(region).toHaveTextContent('Today · Saturday, Dec 19')
    expect(region).not.toHaveTextContent('Today at the track')
    // An old "open" isn't news on race day.
    expect(region).not.toHaveTextContent('Status since')
  })

  it('makes a makeup race day a makeup race day (user, 2026-12-15; D42)', async () => {
    fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-01T13:42:00Z' },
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
    render(<HomePage />)
    const region = await status()
    expect(
      await within(region).findByRole('heading', {
        name: /^Track status: ?Makeup race day!$/,
      }),
    ).toBeInTheDocument()
    expect(region).toHaveTextContent(
      'Makeup for the race on Saturday, December 12',
    )
  })

  it("isn't race day when today's race is off, and says so", async () => {
    fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-01T13:42:00Z' },
      races: [
        {
          date: '2026-12-19',
          ...RACE,
          state: RaceState.POSTPONED,
          postponedTo: '2027-01-09',
        },
        { date: '2027-01-09', ...RACE },
      ],
    })
    render(<HomePage />)
    const region = await status()
    expect(
      await within(region).findByRole('heading', {
        name: /^Track status: ?Open$/,
      }),
    ).toBeInTheDocument()
    const [today, later] = await racesComingUp()
    expect(today).toHaveTextContent('Postponed to Saturday, January 9')
    // No times for a race that isn't happening.
    expect(today).not.toHaveTextContent('Practice & registration')
    expect(later).toHaveTextContent('Sat, Jan 9')
  })

  it('keeps a closure on a race day', async () => {
    fakeSite({
      status: {
        status: TrackStatus.CLOSED_WET,
        changedAt: '2026-12-19T13:42:00Z',
      },
      races: [{ date: '2026-12-19', ...RACE }],
    })
    render(<HomePage />)
    expect(
      await within(await status()).findByRole('heading', {
        name: /^Track status: ?Closed$/,
      }),
    ).toBeInTheDocument()
  })

  it('puts the free clinic on race day', async () => {
    fakeSite({ races: [{ date: '2026-12-19', ...RACE, clinics: CLINIC }] })
    render(<HomePage />)
    expect(await todaysTimes()).toEqual([
      '8:00 amFree clinic with Coach DonnaUntil 9:00 am',
      '9:00 amPractice & registrationUntil 10:30 am',
      '10:30 amRacingRight after practice',
    ])
  })

  it('says practice is on, with the times', async () => {
    fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-01T13:42:00Z' },
      practice: {
        date: '2026-12-19',
        start: '17:00',
        end: '19:00',
        isOn: true,
      },
    })
    render(<HomePage />)
    const region = await status()
    expect(
      await within(region).findByRole('heading', {
        name: /^Track status: ?Practice tonight!$/,
      }),
    ).toBeInTheDocument()
    expect(region).toHaveTextContent('Today · Saturday, Dec 19')
    expect(region).not.toHaveTextContent('Today at the track')
    expect(await todaysTimes()).toEqual([
      '5:00 pmPractice starts',
      '7:00 pmPractice ends',
    ])
  })

  // Closed with practice off, it said nothing of practice (user, 2026-12-22).
  it("says there's no practice on a closed track, and not that it's open", async () => {
    fakeSite({
      status: {
        status: TrackStatus.CLOSED_WET,
        changedAt: '2026-12-19T13:42:00Z',
      },
      practice: {
        date: '2026-12-19',
        start: '17:00',
        end: '19:00',
        isOn: false,
      },
    })
    render(<HomePage />)
    const region = await status()
    expect(
      await within(region).findByRole('heading', {
        name: /^Track status: ?Closed$/,
      }),
    ).toBeInTheDocument()
    expect(region).toHaveTextContent('Wet track')
    expect(within(region).getByText('No practice tonight.')).toHaveClass(
      'hero__why--no-practice',
    )
    expect(region).not.toHaveTextContent('open for riding')
  })

  it("says when there's no practice, and that the track is still open", async () => {
    fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-19T13:42:00Z' },
      practice: {
        date: '2026-12-19',
        start: '17:00',
        end: '19:00',
        isOn: false,
      },
    })
    render(<HomePage />)
    const region = await status()
    expect(
      await within(region).findByRole('heading', {
        name: /^Track status: ?Open$/,
      }),
    ).toBeInTheDocument()
    expect(region).toHaveTextContent('No practice tonight.')
    // Set apart from the rest, so it isn't missed (user, 2026-12-15).
    expect(within(region).getByText('No practice tonight.')).toHaveClass(
      'hero__why--no-practice',
    )
    expect(
      within(region).getByText('The track is still open for riding.'),
    ).toBeInTheDocument()
    expect(region).not.toHaveTextContent(/State Park/)
    expect(region).toHaveTextContent('Status since today at 7:42 am')
  })

  it("says so when the status can't load, and how to try again (user, 2026-12-13)", async () => {
    const site = fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: NOW.toISOString() },
    })
    site.failNext.set('/api/track', 'Down for a moment.')
    render(<HomePage />)
    await statusSays("Can't load the track status right now")
    expect(screen.getByText('Down for a moment.')).toBeVisible()
    // Try again only: no Call button (user, 2026-12-16).
    expect(actions().queryByRole('link')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await statusSays('Open')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull()
  })
})

describe('a phone on weak signal (user, 2026-12-13)', () => {
  // The status this phone saw at 7:42 am.
  const SEEN = {
    checkedAt: '2026-12-19T13:42:00Z',
    reply: {
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-19T13:00:00Z' },
      races: [],
      practice: null,
      planned: [],
    },
  }

  it('says how old the status shown is, and offers to try again', async () => {
    localStorage.setItem(LAST_TRACK_KEY, JSON.stringify(SEEN))
    const site = fakeSite({
      status: { status: TrackStatus.CLOSED_WET, changedAt: NOW.toISOString() },
    })
    site.failNext.set('/api/track', 'Down for a moment.')
    render(<HomePage />)
    expect(
      await screen.findByText(
        "Can't refresh right now. This is from today at 7:42 am, so it may have changed.",
      ),
    ).toBeVisible()
    await statusSays('Open')
    // Remembered from this morning, it's still today's (user, 2026-12-30).
    expect(await status()).toHaveTextContent('Today \u00b7 Saturday, Dec 19')
    expect(actions().getByRole('button', { name: 'Try again' })).toBeVisible()
    expect(actions().queryByRole('link')).toBeNull()
    // Signal back: the status as it is now, and the note gone.
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await statusSays('Closed')
    expect(screen.queryByText(/Can't refresh right now/)).toBeNull()
  })

  it('says so when trying again fails too, so the tap did something', async () => {
    localStorage.setItem(LAST_TRACK_KEY, JSON.stringify(SEEN))
    const site = fakeSite()
    site.failNext.set('/api/track', 'Down for a moment.')
    render(<HomePage />)
    const again = await screen.findByRole('button', { name: 'Try again' })
    site.failNext.set('/api/track', 'Down for a moment.')
    await userEvent.click(again)
    expect(
      await screen.findByText(/^Tried again, but still no luck\./),
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeEnabled()
  })
})

describe('coming up', () => {
  it('lists the races ahead, today first', async () => {
    fakeSite({
      races: [
        { date: '2026-12-19', ...RACE },
        {
          date: '2027-01-09',
          practiceStart: '08:30',
          practiceEnd: '10:00',
          clinics: [],
          name: null,
          fee: null,
          points: RacePoints.SINGLE,
          state: RaceState.ON,
          postponedTo: null,
          makeupFor: null,
        },
      ],
    })
    render(<HomePage />)
    const races = await racesComingUp()
    expect(races).toHaveLength(2)
    expect(races[0]).toHaveTextContent('Today')
    expect(races[0]).toHaveTextContent('9:00 amPractice & registration')
    expect(races[1]).toHaveTextContent('Sat, Jan 9')
    // A later race: its date and points, its name, then practice &
    // registration as P/R, then when racing starts, each on its own line,
    // the labels bold (user, 2026-12-14 and 2026-12-15).
    const lines = within(races[1]).getAllByText(/./, {
      selector: '.next-race__date, .next-race__name, .next-race__times',
    })
    // What's seen: P/R is read out in full to a screen reader.
    const seen = (line: HTMLElement) => {
      const copy = line.cloneNode(true) as HTMLElement
      copy.querySelectorAll('.sr-only').forEach((spoken) => spoken.remove())
      return copy.textContent
    }
    // The date and points on top, then the race's name (user, 2026-12-15).
    expect(lines.map(seen)).toEqual([
      'Sat, Jan 9 · Single point',
      'Local race',
      'P/R 8:30 am to 10:00 am',
      'Racing 10:00 am',
    ])
    expect(
      within(races[1])
        .getAllByText(/^(P\/R|Racing)$/, { selector: 'b, abbr' })
        .map((label) => [label.textContent, label.closest('b') !== null]),
    ).toEqual([
      ['P/R', true],
      ['Racing', true],
    ])
    expect(
      within(races[1]).getByTitle('Practice & registration'),
    ).toHaveTextContent('P/R')
    expect(lines[2]).toHaveTextContent(
      'P/RPractice & registration 8:30 am to 10:00 am',
    )
    // Each race's points (user, 2026-12-13).
    expect(races[0]).toHaveTextContent('Single point')
    expect(
      screen.getByRole('link', { name: 'See the full schedule' }),
    ).toHaveAttribute('href', '/schedule')
  })

  it("shades the next race's plate when it's postponed (user, 2026-12-15)", async () => {
    fakeSite({
      races: [{ date: '2026-12-26', ...RACE, state: RaceState.POSTPONED }],
    })
    const { container } = render(<HomePage />)
    expect(await screen.findByText(/Postponed/)).toBeInTheDocument()
    expect(container.querySelector('.plate--big')).toHaveClass(
      'plate--postponed',
    )
  })

  it('says when a later race is cancelled', async () => {
    fakeSite({
      races: [
        { date: '2026-12-26', ...RACE },
        { date: '2027-01-09', ...RACE, state: RaceState.CANCELLED },
      ],
    })
    render(<HomePage />)
    const [, later] = await racesComingUp()
    expect(later).toHaveTextContent('Sat, Jan 9')
    expect(later).toHaveTextContent('Cancelled')
    expect(later).not.toHaveTextContent('Practice')
  })

  it("names the races and says what entry costs, when they're set", async () => {
    fakeSite({
      races: [
        { date: '2026-12-26', ...RACE, name: 'Gold Cup', fee: 35 },
        { date: '2027-01-09', ...RACE, name: 'Race For Life', fee: 10 },
      ],
    })
    render(<HomePage />)
    const races = await racesComingUp()
    expect(races[0]).toHaveTextContent('Gold Cup')
    expect(races[0]).toHaveTextContent('Entry $35*')
    expect(races[1]).toHaveTextContent('Race For Life')
    // The next race: its date, then its name, then points and entry, each
    // on its own line; a race with no name is a local race (user, 2026-12-15).
    const next = within(screen.getByRole('region', { name: 'Next race' }))
    expect(next.getByText('Gold Cup')).toHaveClass('race-card__name')
    expect(next.getByText('Single point')).toHaveClass('race-card__terms-part')
    expect(
      next.getByText('Single point').closest('.race-card__about'),
    ).toHaveTextContent('Single point · Entry $35*')
    expect(
      within(screen.getByRole('region', { name: 'Next race' })).getByText(
        MEMBERSHIP_NOTE,
      ).parentElement,
    ).toHaveTextContent(
      '* Your first single point race is free. After that, a USA BMX membership is required.',
    )
  })

  it("doesn't invite new riders to a clinic that's off", async () => {
    fakeSite({
      races: [
        {
          date: '2026-12-26',
          ...RACE,
          clinics: CLINIC,
          state: RaceState.CANCELLED,
        },
      ],
    })
    render(<HomePage />)
    await racesComingUp()
    expect(screen.queryByRole('region', { name: 'New to BMX?' })).toBeNull()
  })

  it('lists a free clinic before a race, and invites new riders', async () => {
    fakeSite({
      races: [
        { date: '2026-12-26', ...RACE, clinics: CLINIC },
        { date: '2027-01-09', ...RACE },
        {
          date: '2027-01-16',
          ...RACE,
          clinics: [newClinic(ClinicKind.STRIDER, '08:00', '09:00'), ...CLINIC],
        },
      ],
    })
    render(<HomePage />)
    const races = await racesComingUp()
    expect(races[0]).toHaveTextContent(
      '8:00 amFree clinic with Coach DonnaUntil 9:00 am',
    )
    expect(races[1]).not.toHaveTextContent('clinic')
    // A tag for each kind (D54).
    const tags = (race: HTMLElement) =>
      [...race.querySelectorAll('.tag')].map((tag) => tag.textContent)
    expect(tags(races[2])).toEqual(['Free clinic', 'Strider clinic'])
    const invite = screen.getByRole('region', { name: 'New to BMX?' })
    expect(invite).toHaveTextContent(
      'Come to a free clinic with Coach Donna, then race the same day.',
    )
    expect(invite).toHaveTextContent('Your first single point race is free')
    // Loaners are at the track's events, not every open day.
    expect(invite).toHaveTextContent(
      'Free loaner bikes and helmets at practice, races and clinics',
    )
    // Encouraged every ride, required at races (user, 2026-12-17); gloves
    // recommended, to avoid injury (user, 2026-12-29).
    expect(invite).toHaveTextContent(
      "Wear long sleeves, long pants and closed-toed shoes every time you ride, for safety. They're required at races and other sanctioned events. Gloves are recommended, not required: they help avoid hand injuries in a fall.",
    )
    // Practice says so too: it's every rider, not only new ones.
    expect(screen.getByRole('region', { name: 'Practice' })).toHaveTextContent(
      "Wear long sleeves, long pants and closed-toed shoes every time you ride, for safety. They're required at races and other sanctioned events. Gloves are recommended, not required: they help avoid hand injuries in a fall.",
    )
    expect(
      within(invite).getByRole('link', { name: 'See the clinic dates' }),
    ).toHaveAttribute('href', CLINIC_DATES)
  })

  it('says when practice usually is', async () => {
    fakeSite({ races: [{ date: '2027-01-09', ...RACE }] })
    render(<HomePage />)
    expect(
      await screen.findByText(
        'Practice is most Tuesdays, 5:00 pm to 7:00 pm, announced here on the day.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Free loaner bikes and helmets at practice, races and clinics.',
      ),
    ).toBeInTheDocument()
    // Races, but no clinic: no invitation to one.
    await screen.findByRole('list', { name: 'Races coming up' })
    expect(screen.queryByText(/New to BMX/)).toBeNull()
  })

  it('says when no races are scheduled', async () => {
    fakeSite()
    render(<HomePage />)
    expect(
      await screen.findByText('No races on the schedule yet.'),
    ).toBeInTheDocument()
  })
})

const SAMPLE_WEATHER = {
  current: {
    time: '2026-12-19T10:00',
    temperature_2m: 48.2,
    weather_code: 3,
    wind_speed_10m: 4,
  },
  hourly: {
    time: Array.from(
      { length: 48 },
      (_, i) =>
        `${i < 24 ? '2026-12-18' : '2026-12-19'}T${String(i % 24).padStart(2, '0')}:00`,
    ),
    precipitation: Array.from({ length: 48 }, (_, i) => (i === 30 ? 0.42 : 0)),
  },
  daily: {
    time: ['2026-12-18', '2026-12-19', '2026-12-20'],
    weather_code: [61, 3, 0],
    temperature_2m_max: [50, 55, 60],
    temperature_2m_min: [40, 41, 45],
    precipitation_probability_max: [90, 10, 0],
  },
}

/** Open-Meteo's answer for a dry, warm week: from the 12th to the 24th. */
function dryWeek() {
  const dates = Array.from(
    { length: 13 },
    (_, i) => `2026-12-${String(12 + i).padStart(2, '0')}`,
  )
  const hours = dates.flatMap((d) =>
    Array.from(
      { length: 24 },
      (_, h) => `${d}T${String(h).padStart(2, '0')}:00`,
    ),
  )
  return {
    current: {
      time: '2026-12-19T10:00',
      temperature_2m: 68,
      weather_code: 0,
      wind_speed_10m: 4,
    },
    hourly: { time: hours, precipitation: hours.map(() => 0) },
    daily: {
      time: dates,
      weather_code: dates.map(() => 0),
      temperature_2m_max: dates.map(() => 72),
      temperature_2m_min: dates.map(() => 50),
      precipitation_probability_max: dates.map(() => 0),
      precipitation_sum: dates.map(() => 0),
    },
  }
}

describe('the 7-day track forecast (user, 2026-12-13)', () => {
  const outlook = async () => {
    const region = await screen.findByRole('region', {
      name: 'Track forecast',
    })
    return {
      region,
      days: within(
        within(region).getByRole('list', { name: 'The next 7 days' }),
      ).getAllByRole('listitem'),
    }
  }

  it("shows the next 7 days from the weather, with the operator's days in place", async () => {
    fakeSite({
      weather: dryWeek(),
      planned: [{ date: '2026-12-22', forecast: PlannedForecast.WORK }],
    })
    render(<HomePage />)
    // Saturday, December 19 is today: the forecast starts tomorrow.
    await screen.findByText('68°')
    const { region, days } = await outlook()
    expect(days).toHaveLength(7)
    expect(days[0]).toHaveTextContent('Sunday, December 20: Likely open')
    expect(days[2]).toHaveTextContent(
      'Tuesday, December 22: Closed for track work',
    )
    // Past the weather's last day: nothing to say yet.
    expect(days[6]).toHaveTextContent('Saturday, December 26: No forecast yet')
    expect(region).toHaveTextContent("It's only a forecast, not set in stone")
    // What it is, first thing under the heading (user, 2026-12-30).
    expect(
      within(region).getByText("Moto's best guess for the next 7 days"),
    ).toBeInTheDocument()
  })

  it("still shows the operator's days when the weather can't be read", async () => {
    fakeSite({
      weather: null,
      planned: [{ date: '2026-12-21', forecast: PlannedForecast.WET }],
    })
    render(<HomePage />)
    await screen.findByText("The weather isn't available right now.")
    const { days } = await outlook()
    expect(days[1]).toHaveTextContent(
      'Monday, December 21: Likely closed: wet track',
    )
    expect(days[0]).toHaveTextContent('Sunday, December 20: No forecast yet')
  })
})

describe('why the forecast says what it does (user, 2026-12-13)', () => {
  /** A dry week but for 0.6 in of rain, at an 80% chance, on Monday the 21st. */
  function rainyMonday() {
    const weather = dryWeek()
    const i = weather.daily.time.indexOf('2026-12-21')
    weather.daily.precipitation_probability_max[i] = 80
    weather.daily.precipitation_sum[i] = 0.6
    // The hours agree, as Open-Meteo's do: a day's rain is read from them.
    weather.hourly.precipitation[
      weather.hourly.time.indexOf('2026-12-21T12:00')
    ] = 0.6
    weather.daily.temperature_2m_max[i] = 57.6
    return weather
  }
  const dayButton = (name: string) =>
    within(screen.getByRole('region', { name: 'Track forecast' })).getByRole(
      'button',
      { name },
    )

  it("opens a day's rain chance, rain, high and the reason, and closes it", async () => {
    fakeSite({ weather: rainyMonday() })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<HomePage />)
    await screen.findByText('68°')
    const monday = dayButton('Monday, December 21: Likely closed: wet track')
    expect(monday).toHaveAttribute('aria-expanded', 'false')
    await user.click(monday)
    expect(monday).toHaveAttribute('aria-expanded', 'true')
    const pane = screen.getByRole('region', {
      name: 'Monday, December 21: Likely closed: wet track',
    })
    // Moto's forecast (user, 2026-12-13): Moto at the top, predicting.
    expect(pane.querySelector('.outlook__by .moto-bot')).not.toBeNull()
    expect(within(pane).getByText('Moto predicts')).toBeVisible()
    expect(
      screen.getByText(
        /Moto works it out from the rain and the track's plans\./,
      ),
    ).toBeVisible()
    expect(
      within(pane)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Chance of rain: 80%',
      // The night and the day together (user, 2026-12-13).
      'Rain, 7 PM the night before to 7 PM: about 0.6 in',
      'High: 58°F',
    ])
    expect(pane).toHaveTextContent(
      'Why: Rain is forecast (80% chance, about 0.6 in from 7 PM the night before to 7 PM).',
    )
    await user.click(monday)
    expect(monday).toHaveAttribute('aria-expanded', 'false')
    expect(pane).not.toBeInTheDocument()
  })

  // A newer forecast run can drop rain an earlier one saw (user,
  // 2026-12-13), but the hours ahead are the newest run's: runs that
  // disagreed on a storm's timing counted its rain twice (user, 2026-12-22).
  it('takes the newest forecast for the days ahead, not rain an earlier run had', async () => {
    const weather = dryWeek()
    const hourly = weather.hourly as Record<string, unknown[]>
    hourly.precipitation_probability = hourly.time.map(() => 0)
    const at = hourly.time.indexOf('2026-12-21T12:00')
    fakeSite({
      weather,
      rainMemory: {
        time: ['2026-12-21T12:00'],
        hourly: { precipitation: [0.6], precipitation_probability: [80] },
      },
    })
    expect(at).toBeGreaterThan(0)
    render(<HomePage />)
    await screen.findByText('68°')
    expect(dayButton('Monday, December 21: Likely open')).toBeVisible()
  })

  // The blend missed rain the forecasters expected (user, 2027-01-01).
  it("takes the Weather Service's rain for the days ahead", async () => {
    const weather = dryWeek()
    const hourly = weather.hourly as Record<string, unknown[]>
    hourly.precipitation_probability = hourly.time.map(() => 0)
    fakeSite({
      weather,
      weatherService: {
        updated: '2026-12-19T17:00:00+00:00',
        // Noon at the track, in UTC.
        time: ['2026-12-21T18:00Z'],
        hourly: { precipitation: [0.6], precipitation_probability: [80] },
      },
    })
    render(<HomePage />)
    await screen.findByText('68°')
    expect(
      dayButton('Monday, December 21: Likely closed: wet track'),
    ).toBeVisible()
  })

  // Forecast rain can be far off what fell (user, 2026-12-14).
  it('takes rain measured nearby over the forecast', async () => {
    fakeSite({
      weather: rainyMonday(),
      // Noon at the track, in UTC.
      measuredRain: { time: ['2026-12-21T18:00Z'], inches: [0] },
    })
    render(<HomePage />)
    await screen.findByText('68°')
    expect(dayButton('Monday, December 21: Likely open')).toBeVisible()
  })

  it('says the track set a day, and what the weather alone says', async () => {
    fakeSite({
      weather: rainyMonday(),
      planned: [{ date: '2026-12-24', forecast: PlannedForecast.WORK }],
    })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<HomePage />)
    await screen.findByText('68°')
    await user.click(dayButton('Thursday, December 24: Closed for track work'))
    const pane = screen.getByRole('region', {
      name: 'Thursday, December 24: Closed for track work',
    })
    expect(pane).toHaveTextContent(
      'The track set this day: closed for track work.',
    )
    expect(pane).toHaveTextContent('The weather alone says: likely open.')
    expect(pane).toHaveTextContent('Chance of rain: 0%')
  })

  it("shows one day at a time, and says when the weather doesn't reach a day", async () => {
    fakeSite({ weather: rainyMonday() })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<HomePage />)
    await screen.findByText('68°')
    await user.click(dayButton('Monday, December 21: Likely closed: wet track'))
    await user.click(dayButton('Saturday, December 26: No forecast yet'))
    expect(
      screen.queryByRole('region', { name: /Monday, December 21/ }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('region', {
        name: 'Saturday, December 26: No forecast yet',
      }),
    ).toHaveTextContent("The weather forecast doesn't reach this day yet.")
    expect(
      screen.getByText('Too far ahead for Moto to predict yet'),
    ).toBeVisible()
    expect(screen.queryByText('Moto predicts')).toBeNull()
  })
})

describe('the weather', () => {
  it('hangs a picture of the weather now off the top corner (user, 2026-12-14)', async () => {
    fakeSite({ weather: SAMPLE_WEATHER })
    const { container } = render(<HomePage />)
    const tap = await screen.findByRole('button', {
      name: SkyWords.tap('Cloudy', 48),
    })
    const top = container.querySelector('.top')!
    expect(top).toContainElement(tap)
    expect(top.querySelector('.sky-corner')).toHaveAttribute(
      'data-sky',
      CornerSky.CLOUD,
    )
  })

  it('dresses the top up for a holiday, in place of the weather picture (user, 2026-12-14)', async () => {
    // 6 pm on Christmas Eve at the track.
    vi.setSystemTime(new Date('2026-12-25T00:00:00Z'))
    fakeSite({ weather: SAMPLE_WEATHER })
    const { container } = render(<HomePage />)
    const top = container.querySelector('.top')!
    await waitFor(() =>
      expect(top.querySelector('.holiday')).toHaveAttribute(
        'data-holiday',
        Holiday.CHRISTMAS_EVE,
      ),
    )
    await screen.findByRole('region', { name: 'Weather at the track' })
    expect(top.querySelector('.sky-corner')).toBeNull()
  })

  it('keeps the weather picture on an ordinary day', async () => {
    fakeSite({ weather: SAMPLE_WEATHER })
    const { container } = render(<HomePage />)
    await screen.findByRole('button', { name: SkyWords.tap('Cloudy', 48) })
    expect(container.querySelector('.holiday')).toBeNull()
  })

  it('shows the weather at the track, with credit to Open-Meteo', async () => {
    fakeSite({ weather: SAMPLE_WEATHER })
    render(<HomePage />)
    const weather = await screen.findByRole('region', {
      name: 'Weather at the track',
    })
    expect(await within(weather).findByText('48°')).toBeInTheDocument()
    expect(weather).toHaveTextContent('Cloudy')
    expect(weather).toHaveTextContent('0.42 in of rain in the last 24 hours')
    expect(
      within(weather).getByRole('link', {
        name: 'Weather data by Open-Meteo.com and the National Weather Service',
      }),
    ).toHaveAttribute('href', 'https://open-meteo.com/')
  })

  it('checks the weather again when the page comes back after a while', async () => {
    fakeSite({ weather: null })
    render(<HomePage />)
    await screen.findByText("The weather isn't available right now.")
    const weatherCalls = () =>
      vi
        .mocked(fetch)
        .mock.calls.filter(([url]) => String(url).includes('open-meteo')).length
    expect(weatherCalls()).toBe(1)
    Object.defineProperty(document, 'visibilityState', {
      value: 'visible',
      configurable: true,
    })
    vi.setSystemTime(new Date(NOW.getTime() + 10 * 60 * 1000))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(weatherCalls()).toBe(1)
    vi.setSystemTime(new Date(NOW.getTime() + 31 * 60 * 1000))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(weatherCalls()).toBe(2)
  })

  it('keeps the weather it has when a later check fails', async () => {
    const site = fakeSite({ weather: SAMPLE_WEATHER })
    render(<HomePage />)
    const weather = await screen.findByRole('region', {
      name: 'Weather at the track',
    })
    await within(weather).findByText('48°')
    Object.defineProperty(document, 'visibilityState', {
      value: 'visible',
      configurable: true,
    })
    site.weather = null
    vi.setSystemTime(new Date(NOW.getTime() + 31 * 60 * 1000))
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(weather).toHaveTextContent('48°')
    // It failed, so the next look tries again rather than waiting half an hour.
    const calls = vi
      .mocked(fetch)
      .mock.calls.filter(([url]) => String(url).includes('open-meteo')).length
    vi.setSystemTime(new Date(NOW.getTime() + 33 * 60 * 1000))
    document.dispatchEvent(new Event('visibilitychange'))
    expect(
      vi
        .mocked(fetch)
        .mock.calls.filter(([url]) => String(url).includes('open-meteo'))
        .length,
    ).toBe(calls + 1)
  })

  it("says so when the weather can't load", async () => {
    fakeSite({ weather: null })
    render(<HomePage />)
    expect(
      await screen.findByText("The weather isn't available right now."),
    ).toBeInTheDocument()
  })
})

describe('contact', () => {
  it('gives the track operator and a phone number to tap', async () => {
    fakeSite()
    render(<HomePage />)
    const contact = await screen.findByRole('region', { name: 'Contact' })
    expect(contact).toHaveTextContent('Marshall Mooney')
    expect(contact).toHaveTextContent('Track Operator')
    expect(
      within(contact).getByRole('link', { name: 'Call 205-586-2863' }),
    ).toHaveAttribute('href', 'tel:+12055862863')
  })

  it('gives Coach Donna and her number too (user, 2026-12-17)', async () => {
    fakeSite()
    render(<HomePage />)
    const contact = await screen.findByRole('region', { name: 'Contact' })
    expect(contact).toHaveTextContent('Donna Loebler')
    expect(contact).toHaveTextContent('USA BMX Certified Coach')
    expect(
      within(contact).getByRole('link', { name: 'Call 205-965-0009' }),
    ).toHaveAttribute('href', 'tel:+12059650009')
  })
})

describe('the volunteer star (user, 2026-12-31)', () => {
  it('asks everyone to help run races, at the top beside the status', async () => {
    fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-19T13:42:00Z' },
    })
    render(<HomePage />)
    const region = await status()
    const star = await within(region).findByRole('link', {
      name: 'Volunteer: help run races',
    })
    expect(star).toHaveAttribute('href', Path.VOLUNTEER)
    expect(star).toHaveTextContent('VolunteerHelp run races')
  })

  it('says "Click here" around the circle, over and under its words (user, 2026-12-31)', async () => {
    for (const signedUp of [false, true]) {
      rememberSignedUp(signedUp)
      fakeSite({
        status: { status: TrackStatus.OPEN, changedAt: '2026-12-19T13:42:00Z' },
      })
      const { unmount } = render(<HomePage />)
      const star = await within(await status()).findByRole('link', {
        name: signedUp
          ? "My races: see or change where you're helping"
          : 'Volunteer: help run races',
      })
      const curves = star.querySelectorAll('textPath')
      expect([...curves].map((curve) => curve.textContent)).toEqual([
        'Click here',
        'Click here',
      ])
      // Each follows its own arc: one over the top, one under the bottom.
      const arcs = [...curves].map((curve) =>
        document
          .getElementById(curve.getAttribute('href')!.slice(1))!
          .getAttribute('d'),
      )
      expect(new Set(arcs).size).toBe(2)
      unmount()
    }
  })

  it('takes a phone that signed up to its races', async () => {
    rememberSignedUp(true)
    fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-19T13:42:00Z' },
    })
    render(<HomePage />)
    const star = await within(await status()).findByRole('link', {
      name: "My races: see or change where you're helping",
    })
    expect(star).toHaveAttribute('href', Path.VOLUNTEER)
    expect(star).toHaveTextContent('My racesSee or change')
  })

  /**
   * The star, and that it floats beside the status word, read after it and
   * before today's times (user, 2027-01-01: it takes no room of its own).
   */
  async function starBesideTheWord() {
    const region = await status()
    const star = await within(region).findByRole('link', {
      name: 'Volunteer: help run races',
    })
    const word = within(region).getByRole('heading', {
      name: /^Track status:/,
    })
    const times = screen.getByRole('list', { name: "Today's times" })
    expect(
      word.compareDocumentPosition(star) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      star.compareDocumentPosition(times) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  }

  it('stays on race day, beside the word', async () => {
    fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-01T13:42:00Z' },
      races: [{ date: '2026-12-19', ...RACE }],
    })
    render(<HomePage />)
    await starBesideTheWord()
  })

  it('stays on a practice night, beside the word', async () => {
    fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-01T13:42:00Z' },
      practice: {
        date: '2026-12-19',
        start: '17:00',
        end: '19:00',
        isOn: true,
      },
    })
    render(<HomePage />)
    await starBesideTheWord()
  })

  it('stays when the track is closed', async () => {
    fakeSite({
      status: {
        status: TrackStatus.CLOSED_WET,
        changedAt: '2026-12-19T13:42:00Z',
      },
    })
    render(<HomePage />)
    expect(
      await within(await status()).findByRole('link', {
        name: 'Volunteer: help run races',
      }),
    ).toBeInTheDocument()
  })

  it("waits for the status, so it never stands in for one that can't load", async () => {
    const site = fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: NOW.toISOString() },
    })
    site.failNext.set('/api/track', 'Down for a moment.')
    render(<HomePage />)
    await statusSays("Can't load the track status right now")
    expect(
      screen.queryByRole('link', { name: 'Volunteer: help run races' }),
    ).toBeNull()
  })
})

// Rain no forecast saw, measured after the track was set open (user,
// 2027-01-02).
describe('saying the track may be wet', () => {
  // 0.4 in from 6 to 7 AM at the track, in UTC.
  const SHOWER = { time: ['2026-12-19T13:00Z'], inches: [0.4] }

  it('says so when rain measured this morning may have wet the track', async () => {
    fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-18T15:00:00Z' },
      weather: dryWeek(),
      measuredRain: SHOWER,
    })
    render(<HomePage />)
    await statusSays('May be wet')
    expect(await status()).toHaveTextContent(
      'Open, but it rained this morning.',
    )
    expect(screen.queryByText('Come ride!')).toBeNull()
  })

  it('says Open once the operator said to leave it as it is, after the rain', async () => {
    fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-18T15:00:00Z' },
      fineAt: '2026-12-19T14:00:00.000Z',
      weather: dryWeek(),
      measuredRain: SHOWER,
    })
    render(<HomePage />)
    await screen.findByText('68°')
    await statusSays('Come ride!')
    expect(await status()).not.toHaveTextContent('May be wet')
  })

  it('says Open once the track was set after the rain', async () => {
    fakeSite({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-19T14:00:00Z' },
      weather: dryWeek(),
      measuredRain: SHOWER,
    })
    render(<HomePage />)
    await screen.findByText('68°')
    await statusSays('Come ride!')
    expect(await status()).not.toHaveTextContent('May be wet')
  })
})
