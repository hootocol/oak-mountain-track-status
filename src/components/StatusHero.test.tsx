// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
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
