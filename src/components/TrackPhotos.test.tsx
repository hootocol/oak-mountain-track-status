// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CAMERAS_PATH,
  cameraPhotoPath,
  type TrackPhoto,
} from '../../shared/cameras'
import { TrackPhotos } from './TrackPhotos'
import { TrackPhotosWords } from './trackPhotosWords'

const FIRST: TrackPhoto = {
  id: 12,
  name: 'First half',
  takenAt: '2026-12-18T21:00:00.000Z',
}
const SECOND: TrackPhoto = {
  id: 13,
  name: 'Second half',
  takenAt: '2026-12-18T21:00:00.000Z',
}

let photos: TrackPhoto[] | null
let asked: number
/** Holds the site's answers until let go, to see the pane in between. */
let hold: Promise<void> | null

beforeEach(() => {
  photos = [FIRST, SECOND]
  asked = 0
  hold = null
  vi.stubGlobal('fetch', async (path: string) => {
    asked++
    if (hold) await hold
    return path === CAMERAS_PATH && photos !== null
      ? Response.json({ photos })
      : Response.json({ error: 'no' }, { status: 503 })
  })
})

describe('Track photos (user, 2026-12-17)', () => {
  it("opens a pane with each camera's newest photo, named, with when it was taken", async () => {
    render(<TrackPhotos now={new Date('2026-12-18T21:20:00Z')} />)
    await userEvent.click(
      await screen.findByRole('button', { name: TrackPhotosWords.SEE }),
    )
    const pane = screen.getByRole('dialog', { name: TrackPhotosWords.HEADING })
    // Nothing under the heading: not every camera is on the site, and each
    // photo's time says how recent it is (user, 2026-12-18).
    expect(pane).not.toHaveAttribute('aria-describedby')
    expect(pane.querySelector('.sheet__date')).toBeNull()
    // From the bottom, as the other panes, with the bar to drag it down
    // (user, 2026-12-18), not dropped from the camera at the top.
    expect(pane.closest('.sheet')).toHaveClass('sheet--bottom')
    expect(pane.closest('.sheet')).not.toHaveClass('sheet--reveal')
    expect(pane.querySelector('.sheet__handle')).not.toBeNull()
    const shown = within(pane).getAllByRole('img')
    expect(shown.map((img) => img.getAttribute('src'))).toEqual([
      cameraPhotoPath(12, FIRST.takenAt),
      cameraPhotoPath(13, SECOND.takenAt),
    ])
    expect(within(pane).getByText('First half')).toBeTruthy()
    expect(within(pane).getAllByText('Taken today at 3:00 pm')).toHaveLength(2)
  })

  it('has no button when no camera has a new photo', async () => {
    photos = []
    render(<TrackPhotos now={new Date('2026-12-18T21:20:00Z')} />)
    await vi.waitFor(() => expect(asked).toBe(1))
    await new Promise((done) => setTimeout(done, 20))
    expect(screen.queryByRole('button')).toBeNull()
  })

  it("has no button when the photos can't be reached", async () => {
    photos = null
    render(<TrackPhotos now={new Date('2026-12-18T21:20:00Z')} />)
    await vi.waitFor(() => expect(asked).toBe(1))
    await new Promise((done) => setTimeout(done, 20))
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('on a page left open, drops photos as they get old and looks again each hour', async () => {
    const { rerender } = render(
      <TrackPhotos now={new Date('2026-12-18T21:20:00Z')} />,
    )
    await screen.findByRole('button', { name: TrackPhotosWords.SEE })
    expect(asked).toBe(1)
    // Past three hours old, with nothing newer: no button.
    photos = []
    rerender(<TrackPhotos now={new Date('2026-12-19T00:01:00Z')} />)
    expect(screen.queryByRole('button')).toBeNull()
    await vi.waitFor(() => expect(asked).toBe(2))
    // Within the same hour, it doesn't look again.
    rerender(<TrackPhotos now={new Date('2026-12-19T00:30:00Z')} />)
    await new Promise((done) => setTimeout(done, 20))
    expect(asked).toBe(2)
  })
  it("looks again on opening, so a photo read since isn't shown at its old address", async () => {
    render(<TrackPhotos now={new Date('2026-12-18T21:20:00Z')} />)
    const see = await screen.findByRole('button', {
      name: TrackPhotosWords.SEE,
    })
    const newer = { ...FIRST, takenAt: '2026-12-18T21:10:00.000Z' }
    photos = [newer]
    let letGo = () => {}
    hold = new Promise((done) => (letGo = done))
    await userEvent.click(see)
    const pane = screen.getByRole('dialog', { name: TrackPhotosWords.HEADING })
    // Never the old address, even for a moment.
    expect(
      within(pane)
        .queryAllByRole('img')
        .map((img) => img.getAttribute('src')),
    ).not.toContain(cameraPhotoPath(12, FIRST.takenAt))
    expect(within(pane).getByText(TrackPhotosWords.LOOKING)).toBeTruthy()
    letGo()
    await vi.waitFor(() =>
      expect(
        within(pane)
          .getAllByRole('img')
          .map((img) => img.getAttribute('src')),
      ).toEqual([cameraPhotoPath(12, newer.takenAt)]),
    )
  })

  it('keeps an open pane open when its photos get old, saying so', async () => {
    const { rerender } = render(
      <TrackPhotos now={new Date('2026-12-18T21:20:00Z')} />,
    )
    await userEvent.click(
      await screen.findByRole('button', { name: TrackPhotosWords.SEE }),
    )
    rerender(<TrackPhotos now={new Date('2026-12-19T00:01:00Z')} />)
    const pane = screen.getByRole('dialog', { name: TrackPhotosWords.HEADING })
    expect(within(pane).queryAllByRole('img')).toEqual([])
    expect(within(pane).getByText(TrackPhotosWords.NONE)).toBeTruthy()
  })
  it('keeps the photos it has when a look on opening fails', async () => {
    render(<TrackPhotos now={new Date('2026-12-18T21:20:00Z')} />)
    const see = await screen.findByRole('button', {
      name: TrackPhotosWords.SEE,
    })
    photos = null
    await userEvent.click(see)
    const pane = screen.getByRole('dialog', { name: TrackPhotosWords.HEADING })
    await vi.waitFor(() =>
      expect(within(pane).getAllByRole('img')).toHaveLength(2),
    )
    expect(within(pane).queryByText(TrackPhotosWords.NONE)).toBeNull()
  })
})
