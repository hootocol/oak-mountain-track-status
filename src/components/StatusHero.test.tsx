// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { TrackStatus, TrackView } from '../../shared/track'
import { StatusHero } from './StatusHero'

// 10 am Saturday, December 19 at the track.
const NOW = new Date('2026-12-19T16:00:00Z')
const STATUS = {
  status: TrackStatus.OPEN,
  changedAt: '2026-12-18T15:00:00Z',
}

function hero(checkedAt: string) {
  render(
    <StatusHero
      view={{ kind: TrackView.OPEN }}
      status={STATUS}
      error={null}
      now={NOW}
      checkedAt={checkedAt}
    />,
  )
}

// The volunteer star floats beside the status word, so it takes no room of
// its own (user, 2027-01-01: "I don't think it should take up any"): it
// sits with the word, never in a row under the status line. Read after the
// word, so the status is still heard first.
describe('what sits beside the status (user, 2027-01-01)', () => {
  const views = [
    { kind: TrackView.OPEN },
    { kind: TrackView.CLOSED, reason: TrackStatus.CLOSED_WET },
  ] as const
  for (const view of views) {
    it(`sits with the status word, not under the status line (${view.kind})`, () => {
      const { container } = render(
        <StatusHero
          view={view}
          status={STATUS}
          error={null}
          now={NOW}
          checkedAt="2026-12-19T13:42:00Z"
          beside={<a href="/volunteer">Volunteer</a>}
        />,
      )
      const word = screen.getByRole('heading', { name: /^Track status:/ })
      const head = word.parentElement!
      expect(head).toHaveClass('hero__head')
      expect(within(head).getByRole('link', { name: 'Volunteer' })).toBe(
        head.lastElementChild,
      )
      expect(container.querySelector('.hero__foot a')).toBeNull()
      // The status line stays where it was.
      expect(container.querySelector('.hero__foot')).toHaveTextContent(
        'Status since yesterday at 9:00 am',
      )
    })
  }
})

describe("the status's day (user, 2026-12-30)", () => {
  it('says today when the status was checked today', () => {
    hero('2026-12-19T13:42:00Z')
    expect(screen.getByText('Today \u00b7 Saturday, Dec 19')).toBeVisible()
  })

  // A page left open past midnight with no signal still shows what it last
  // loaded: that's yesterday's, so it isn't called today's.
  it("doesn't call a status checked yesterday today's", () => {
    hero('2026-12-19T05:50:00Z') // 11:50 pm Friday at the track
    expect(screen.queryByText(/^Today/)).toBeNull()
    expect(
      screen.getByRole('heading', { name: /^Track status: ?Open$/ }),
    ).toBeVisible()
    expect(screen.getByText('Status since yesterday at 9:00 am')).toBeVisible()
  })
})

// Rain that fell after the track was set open (user, 2027-01-02: B, the
// word itself).
describe('saying the track may be wet', () => {
  const WET = { inches: 0.21, fromHour: 6, barelyDries: true }
  const practice = {
    date: '2026-12-19',
    start: '18:00',
    end: '20:00',
    isOn: true,
  }
  const show = (view: Parameters<typeof StatusHero>[0]['view']) =>
    render(
      <StatusHero
        view={view}
        status={STATUS}
        error={null}
        now={NOW}
        checkedAt="2026-12-19T13:42:00Z"
        wet={WET}
      />,
    )

  it('puts "May be wet" in place of Open, and says why', () => {
    const { container } = show({ kind: TrackView.OPEN })
    const word = screen.getByRole('heading', { name: /^Track status:/ })
    expect(word).toHaveTextContent('May be wet')
    expect(word).toHaveClass('hero__word--wet')
    expect(screen.getByText('Open, but it rained this morning.')).toBeVisible()
    expect(
      screen.getByText(
        "About 0.2 in fell near the track around 6 am, and today won't dry it much. It may not be worth the trip.",
      ),
    ).toBeVisible()
    expect(screen.queryByText('Come ride!')).toBeNull()
    // When the status was set still shows.
    expect(container.querySelector('.hero__foot')).toHaveTextContent(
      'Status since yesterday',
    )
  })

  it('says so on a practice day too, with the times', () => {
    show({ kind: TrackView.PRACTICE, practice })
    const word = screen.getByRole('heading', { name: /^Track status:/ })
    expect(word).toHaveTextContent('May be wet')
    expect(
      screen.getByText('Practice tonight, but it rained this morning.'),
    ).toBeVisible()
    expect(screen.getByText('Practice starts')).toBeVisible()
  })

  it('says it on an open track with no practice, and that there is none', () => {
    show({
      kind: TrackView.NO_PRACTICE,
      practice: { ...practice, isOn: false },
    })
    expect(
      screen.getByRole('heading', { name: /^Track status:/ }),
    ).toHaveTextContent('May be wet')
    expect(screen.getByText('Open, but it rained this morning.')).toBeVisible()
    expect(screen.getByText('No practice tonight.')).toBeVisible()
  })

  it("doesn't say it when the track is closed", () => {
    show({ kind: TrackView.CLOSED, reason: TrackStatus.CLOSED_WET })
    expect(screen.queryByText('May be wet')).toBeNull()
  })
})
