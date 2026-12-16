// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  PointsKind,
  type Ranking,
  type RiderPoints,
} from '../../shared/riderPoints'
import { fakeSite } from '../test/fakeApi'
import { RiderPointsPage } from './RiderPointsPage'

afterEach(() => {
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

const ranking = (
  kind: PointsKind,
  area: string,
  group: string,
  riderClass: string | null,
  place: number,
  points: number,
): Ranking => ({ kind, area, group, riderClass, place, points })

const BRADEN: RiderPoints = {
  name: 'Braden Beebe',
  from: 'Pelham, AL',
  rankings: [
    ranking(PointsKind.DISTRICT, 'AL01', 'Boys', '10 Expert', 3, 412),
    ranking(PointsKind.DISTRICT, 'AL01', 'Cruiser', '10 Cruiser', 1, 230),
    ranking(PointsKind.GOLD_CUP, 'South East', '10 Expert', '10 Expert', 2, 90),
    ranking(PointsKind.NAG, '', '10 Boys', null, 5, 1450),
    ranking(PointsKind.NATIONAL, '', 'Boys', '10 Expert', 41, 1200),
  ],
}
const BRADY: RiderPoints = {
  name: 'Brady Bell',
  from: null,
  rankings: [
    ranking(PointsKind.DISTRICT, 'GA01', 'Boys', '21-25 Expert', 5, 80),
  ],
}

async function find(name: string) {
  const user = userEvent.setup()
  render(<RiderPointsPage />)
  await user.type(screen.getByRole('searchbox', { name: "Rider's name" }), name)
  await user.click(screen.getByRole('button', { name: 'Find' }))
  return user
}

const rows = (name: string) =>
  within(screen.getByRole('table', { name }))
    .getAllByRole('row')
    .slice(1)
    .map((row) => row.textContent)

describe('rider points (D44)', () => {
  it('opens the rider when one matches, with every ranking together', async () => {
    fakeSite({ riders: [BRADEN, BRADY] })
    await find('beebe')
    const card = await screen.findByRole('article', { name: 'Braden Beebe' })
    expect(
      within(card).getByText('From', { selector: 'dt' }).nextSibling,
    ).toHaveTextContent('Pelham, AL')
    expect(
      within(card).getByText('Age', { selector: 'dt' }).nextSibling,
    ).toHaveTextContent('10')
    expect(
      within(card).getByText('Class', { selector: 'dt' }).nextSibling,
    ).toHaveTextContent('10 Expert')
    expect(
      within(card).getByText('Cruiser', { selector: 'dt' }).nextSibling,
    ).toHaveTextContent('10 Cruiser')
    // District and national places are among every age in a class list.
    expect(rows('District')).toEqual(['AL01Boys3rd412', 'AL01Cruiser1st230'])
    expect(rows('Gold Cup')).toEqual(['South East10 Expert2nd90'])
    expect(rows('National age group (NAG)')).toEqual(['10 Boys5th1,450'])
    expect(rows('National')).toEqual(['Boys41st1,200'])
    expect(card).toHaveTextContent(
      "From USA BMX's 2026 standings, as read Wednesday, December 16.",
    )
  })

  it('lists the riders when more than one matches, to pick from', async () => {
    fakeSite({ riders: [BRADEN, BRADY] })
    const user = await find('bra')
    const list = await screen.findByRole('list', { name: 'Riders found' })
    const picks = within(list).getAllByRole('button')
    expect(picks.map((pick) => pick.textContent)).toEqual([
      'Braden BeebePelham, ALAL01, 10 Expert, 10 Cruiser',
      'Brady BellGA01, 21-25 Expert',
    ])
    await user.click(picks[1])
    expect(
      screen.getByRole('article', { name: 'Brady Bell' }),
    ).toBeInTheDocument()
    // Where a screen reader or keyboard goes on: the rider picked.
    expect(screen.getByRole('heading', { name: 'Brady Bell' })).toHaveFocus()
    expect(screen.queryByRole('table', { name: 'Gold Cup' })).toBeNull()
    await user.click(
      screen.getByRole('button', { name: 'Back to the 2 riders found' }),
    )
    expect(
      await screen.findByRole('list', { name: 'Riders found' }),
    ).toBeInTheDocument()
    expect(screen.getByText('2 riders match. Pick one.')).toHaveFocus()
  })

  it("goes back to the riders found with the phone's Back, without asking again (user, 2026-12-15)", async () => {
    const site = fakeSite({ riders: [BRADEN, BRADY] })
    const user = await find('bra')
    const list = await screen.findByRole('list', { name: 'Riders found' })
    await user.click(within(list).getAllByRole('button')[1])
    expect(
      screen.getByRole('article', { name: 'Brady Bell' }),
    ).toBeInTheDocument()
    const asked = site.calls.length
    window.history.back()
    expect(
      await screen.findByRole('list', { name: 'Riders found' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('article')).toBeNull()
    expect(screen.getByText('2 riders match. Pick one.')).toHaveFocus()
    // Forward opens the rider again.
    window.history.forward()
    expect(
      await screen.findByRole('article', { name: 'Brady Bell' }),
    ).toBeInTheDocument()
    expect(site.calls.length).toBe(asked)
  })

  it("leaves another page's history entry alone when a search answers after leaving", async () => {
    const site = fakeSite({ riders: [BRADEN, BRADY] })
    let answer = () => {}
    site.holdRiders = new Promise((done) => (answer = done))
    await find('bra')
    // Gone elsewhere before the answer came.
    window.history.pushState(null, '', '/elsewhere?x=1')
    window.dispatchEvent(new PopStateEvent('popstate'))
    answer()
    await new Promise((done) => setTimeout(done, 50))
    expect(window.location.search).toBe('?x=1')
    expect(window.history.state).toBeNull()
  })

  it('asks afresh after a reload, which keeps the history entry', async () => {
    const site = fakeSite({ riders: [BRADEN] })
    // As a reload finds it: an entry kept by the visit before.
    const stale = { name: 'Old Rider', from: null, rankings: [] }
    window.history.replaceState(
      {
        riderPoints: {
          found: { name: 'beebe', search: { riders: [stale] } },
          picked: null,
          visit: 'the visit before',
        },
      },
      '',
      '/rider-points?name=beebe',
    )
    render(<RiderPointsPage />)
    expect(
      await screen.findByRole('article', { name: 'Braden Beebe' }),
    ).toBeInTheDocument()
    expect(site.calls.some((call) => call.path.endsWith('/riders'))).toBe(true)
  })

  it('goes back to the riders found from the button, as Back does', async () => {
    fakeSite({ riders: [BRADEN, BRADY] })
    const user = await find('bra')
    const list = await screen.findByRole('list', { name: 'Riders found' })
    await user.click(within(list).getAllByRole('button')[0])
    const before = window.history.length
    await user.click(
      screen.getByRole('button', { name: 'Back to the 2 riders found' }),
    )
    expect(
      await screen.findByRole('list', { name: 'Riders found' }),
    ).toBeInTheDocument()
    // The rider's step is undone, not one more added on top.
    expect(window.history.length).toBe(before)
    expect(window.history.state).toMatchObject({
      riderPoints: { picked: null },
    })
  })

  it('looks in a past season', async () => {
    const site = fakeSite({
      riders: [BRADEN],
      pointsSeasons: ['2026', '2025'],
    })
    const user = await find('beebe')
    await screen.findByRole('article', { name: 'Braden Beebe' })
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Season' }),
      '2025',
    )
    expect(
      await screen.findByText("From USA BMX's 2025 standings."),
    ).toBeInTheDocument()
    expect(site.riderSearches.at(-1)).toEqual({
      name: 'beebe',
      season: '2025',
    })
    expect(window.location.search).toBe('?name=beebe&season=2025')
  })

  it('keeps to the newest season for a new name, unless one was picked', async () => {
    const site = fakeSite({
      riders: [BRADEN, BRADY],
      pointsSeasons: ['2026', '2025'],
    })
    const user = await find('beebe')
    await screen.findByRole('article', { name: 'Braden Beebe' })
    const box = screen.getByRole('searchbox', { name: "Rider's name" })
    await user.clear(box)
    await user.type(box, 'bell')
    await user.click(screen.getByRole('button', { name: 'Find' }))
    await screen.findByRole('article', { name: 'Brady Bell' })
    expect(site.riderSearches.at(-1)).toEqual({ name: 'bell', season: null })
  })

  it('says, as it happens, when no rider matches', async () => {
    fakeSite({ riders: [BRADEN] })
    await find('zed')
    expect(await screen.findByRole('status')).toHaveTextContent(
      "No rider named “zed” in USA BMX's 2026 standings. Check the spelling, or try just the last name.",
    )
  })

  it('asks for more of a name too short to look for', async () => {
    const site = fakeSite({ riders: [BRADEN] })
    await find('be')
    expect(
      await screen.findByText('Type at least 3 letters of the name.'),
    ).toBeInTheDocument()
    expect(site.riderSearches).toEqual([])
  })

  it('says when more riders match than are shown', async () => {
    fakeSite({ riders: [BRADEN, BRADY], ridersMore: true })
    await find('bra')
    expect(
      await screen.findByText(
        'More riders match than are shown. Type more of the name.',
      ),
    ).toBeInTheDocument()
  })

  it('asks for more of the name when too many riders match to show', async () => {
    fakeSite({ riders: [], ridersMore: true })
    await find('sam')
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Too many riders match to show. Type more of the name.',
    )
  })

  it("says the standings haven't been read yet, before the first night", async () => {
    fakeSite({ riders: [], pointsReadOn: null })
    await find('beebe')
    expect(
      await screen.findByText(
        "USA BMX's standings are read each night, and the first read hasn't finished yet. Try again tomorrow.",
      ),
    ).toBeInTheDocument()
  })

  it('searches for a name in the address, as a link from Moto would give', async () => {
    fakeSite({ riders: [BRADEN] })
    window.history.replaceState(null, '', '/rider-points?name=beebe')
    render(<RiderPointsPage />)
    expect(
      await screen.findByRole('article', { name: 'Braden Beebe' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('searchbox', { name: "Rider's name" })).toHaveValue(
      'beebe',
    )
  })
})
