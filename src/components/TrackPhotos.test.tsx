// @vitest-environment jsdom
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CAMERAS_PATH,
  cameraPhotoPath,
  type TrackPhoto,
} from '../../shared/cameras'
import { AlertTopic } from '../../shared/alerts'
import {
  FENCE_CLIPS_PATH,
  fenceClipVideoPath,
  type FenceClip,
} from '../../shared/fence'
import { formatUpdated } from '../../shared/trackTime'
import { topicsHere } from '../pushAlerts'
import { FENCE_CLIP_SEEN, FENCE_CLIP_SHOWN_EVENT } from '../fenceClipSeen'
import { TrackPhotos } from './TrackPhotos'

vi.mock('../pushAlerts', () => ({ topicsHere: vi.fn(async () => []) }))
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
let clips: FenceClip[]
let asked: number
/** Holds the site's answers until let go, to see the pane in between. */
let hold: Promise<void> | null

beforeEach(() => {
  photos = [FIRST, SECOND]
  clips = []
  asked = 0
  hold = null
  localStorage.clear()
  vi.mocked(topicsHere).mockResolvedValue([])
  vi.stubGlobal('fetch', async (path: string) => {
    if (path === FENCE_CLIPS_PATH) return Response.json({ clips })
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

  // Never hidden (user, 2026-12-18: "Never hide the camera button").
  it('keeps the button when no camera has a new photo, the pane saying so', async () => {
    photos = []
    render(<TrackPhotos now={new Date('2026-12-18T21:20:00Z')} />)
    await vi.waitFor(() => expect(asked).toBe(1))
    await userEvent.click(
      screen.getByRole('button', { name: TrackPhotosWords.SEE }),
    )
    const pane = screen.getByRole('dialog', { name: TrackPhotosWords.HEADING })
    expect(await within(pane).findByText(TrackPhotosWords.NONE)).toBeTruthy()
  })

  it("keeps the button when the photos can't be reached", async () => {
    photos = null
    render(<TrackPhotos now={new Date('2026-12-18T21:20:00Z')} />)
    await vi.waitFor(() => expect(asked).toBe(1))
    await new Promise((done) => setTimeout(done, 20))
    expect(
      screen.getByRole('button', { name: TrackPhotosWords.SEE }),
    ).toBeTruthy()
  })

  it('at night with no photo, the pane says the cameras rest', async () => {
    photos = []
    render(<TrackPhotos now={new Date('2026-12-19T05:30:00Z')} />)
    await userEvent.click(
      screen.getByRole('button', { name: TrackPhotosWords.SEE }),
    )
    const pane = screen.getByRole('dialog', { name: TrackPhotosWords.HEADING })
    expect(await within(pane).findByText(TrackPhotosWords.NIGHT)).toBeTruthy()
    expect(within(pane).queryByText(TrackPhotosWords.NONE)).toBeNull()
  })

  it('on a page left open, drops photos as they get old and looks again each hour', async () => {
    const { rerender } = render(
      <TrackPhotos now={new Date('2026-12-18T21:20:00Z')} />,
    )
    await screen.findByRole('button', { name: TrackPhotosWords.SEE })
    expect(asked).toBe(1)
    // Past three hours old, with nothing newer: the button stays.
    photos = []
    rerender(<TrackPhotos now={new Date('2026-12-19T00:01:00Z')} />)
    expect(
      screen.getByRole('button', { name: TrackPhotosWords.SEE }),
    ).toBeTruthy()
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

  it("at night, shows the evening's last photos with when each was taken, saying the cameras rest (user, 2026-12-18)", async () => {
    const evening = { ...FIRST, takenAt: '2026-12-19T01:10:00.000Z' } // 7:10 pm
    photos = [evening]
    const night = new Date('2026-12-19T05:30:00Z') // 11:30 pm
    render(<TrackPhotos now={night} />)
    await userEvent.click(
      await screen.findByRole('button', { name: TrackPhotosWords.SEE }),
    )
    const pane = screen.getByRole('dialog', { name: TrackPhotosWords.HEADING })
    await within(pane).findByRole('img')
    expect(within(pane).getByText('Taken today at 7:10 pm')).toBeTruthy()
    expect(within(pane).getByText(TrackPhotosWords.NIGHT)).toBeTruthy()
    expect(TrackPhotosWords.NIGHT).toBe(
      'The cameras rest overnight. New photos come after 6:00 am.',
    )
  })

  it('says nothing of the night by day', async () => {
    render(<TrackPhotos now={new Date('2026-12-18T21:20:00Z')} />)
    await userEvent.click(
      await screen.findByRole('button', { name: TrackPhotosWords.SEE }),
    )
    const pane = screen.getByRole('dialog', { name: TrackPhotosWords.HEADING })
    await within(pane).findAllByRole('img')
    expect(within(pane).queryByText(/rest overnight/)).toBeNull()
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

describe('Fence alert clips (D47)', () => {
  const NOW = new Date('2026-12-18T21:20:00Z')
  const GATE: FenceClip = {
    id: '7',
    camera: 'Gate',
    recordedAt: '2026-12-18T05:40:00.000Z',
    isTest: false,
  }
  const OLDER: FenceClip = {
    id: '6',
    camera: 'Gate',
    recordedAt: '2026-12-16T06:10:00.000Z',
    isTest: false,
  }

  it('lists the clips for a phone that gets fence alerts, each played when tapped', async () => {
    vi.mocked(topicsHere).mockResolvedValue([AlertTopic.FENCE])
    localStorage.setItem(FENCE_CLIP_SEEN, '7')
    clips = [GATE, OLDER]
    photos = []
    render(<TrackPhotos now={NOW} />)
    await userEvent.click(
      await screen.findByRole('button', { name: TrackPhotosWords.SEE }),
    )
    const list = screen.getByRole('list', { name: TrackPhotosWords.CLIPS })
    const items = within(list).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      expect.stringContaining('Gate camera, yesterday at 11:40 pm'),
      expect.stringContaining(
        `Gate camera, ${formatUpdated(OLDER.recordedAt, NOW)}`,
      ),
    ])
    expect(screen.queryByLabelText(TrackPhotosWords.CLIP)).toBeNull()
    await userEvent.click(
      within(items[1]).getByRole('button', { name: TrackPhotosWords.PLAY }),
    )
    expect(screen.getByLabelText(TrackPhotosWords.CLIP)).toHaveAttribute(
      'src',
      fenceClipVideoPath('6'),
    )
  })

  // The test alert's clip, to watch again once closed (user, 2026-12-19).
  it("lists a test alert's clip, marked as a test", async () => {
    vi.mocked(topicsHere).mockResolvedValue([AlertTopic.FENCE])
    localStorage.setItem(FENCE_CLIP_SEEN, '7')
    clips = [{ ...GATE, isTest: true }]
    photos = []
    render(<TrackPhotos now={NOW} />)
    await userEvent.click(
      await screen.findByRole('button', { name: TrackPhotosWords.SEE }),
    )
    const list = screen.getByRole('list', { name: TrackPhotosWords.CLIPS })
    expect(within(list).getByRole('listitem').textContent).toContain(
      'Test alert: Gate camera, yesterday at 11:40 pm',
    )
  })

  it('opens by itself for a clip not seen yet, then not again', async () => {
    vi.mocked(topicsHere).mockResolvedValue([AlertTopic.FENCE])
    localStorage.setItem(FENCE_CLIP_SEEN, '6')
    clips = [GATE, OLDER]
    const { unmount } = render(<TrackPhotos now={NOW} />)
    expect(
      await screen.findByRole('dialog', { name: TrackPhotosWords.HEADING }),
    ).toBeInTheDocument()
    expect(await screen.findByLabelText(TrackPhotosWords.CLIP)).toHaveAttribute(
      'src',
      fenceClipVideoPath('7'),
    )
    expect(localStorage.getItem(FENCE_CLIP_SEEN)).toBe('7')
    unmount()
    render(<TrackPhotos now={NOW} />)
    await screen.findByRole('button', { name: TrackPhotosWords.SEE })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  // A tapped fence alert brought the open app forward without opening the
  // clip (user, 2026-12-22): the page only looked each hour, or on opening.
  it('looks again when the app comes back to the front, opening a clip that came meanwhile', async () => {
    vi.mocked(topicsHere).mockResolvedValue([AlertTopic.FENCE])
    localStorage.setItem(FENCE_CLIP_SEEN, '6')
    clips = [OLDER]
    render(<TrackPhotos now={NOW} />)
    await screen.findByRole('button', { name: TrackPhotosWords.SEE })
    await vi.waitFor(() => expect(topicsHere).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).toBeNull()
    clips = [GATE, OLDER]
    document.dispatchEvent(new Event('visibilitychange'))
    expect(await screen.findByLabelText(TrackPhotosWords.CLIP)).toHaveAttribute(
      'src',
      fenceClipVideoPath('7'),
    )
  })

  it('closes the pane it opened by itself when a tapped alert shows the same clip', async () => {
    vi.mocked(topicsHere).mockResolvedValue([AlertTopic.FENCE])
    localStorage.setItem(FENCE_CLIP_SEEN, '6')
    clips = [GATE, OLDER]
    render(<TrackPhotos now={NOW} />)
    await screen.findByLabelText(TrackPhotosWords.CLIP)
    act(() => {
      window.dispatchEvent(
        new CustomEvent(FENCE_CLIP_SHOWN_EVENT, { detail: '6' }),
      )
    })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    act(() => {
      window.dispatchEvent(
        new CustomEvent(FENCE_CLIP_SHOWN_EVENT, { detail: '7' }),
      )
    })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it("doesn't look again when the app goes to the back", async () => {
    vi.mocked(topicsHere).mockResolvedValue([AlertTopic.FENCE])
    localStorage.setItem(FENCE_CLIP_SEEN, '6')
    clips = [OLDER]
    render(<TrackPhotos now={NOW} />)
    await vi.waitFor(() => expect(topicsHere).toHaveBeenCalledTimes(1))
    clips = [GATE, OLDER]
    const hidden = vi
      .spyOn(document, 'visibilityState', 'get')
      .mockReturnValue('hidden')
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((resolve) => setTimeout(resolve, 50))
    hidden.mockRestore()
    expect(topicsHere).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it("doesn't open by itself the first time, with clips from before", async () => {
    vi.mocked(topicsHere).mockResolvedValue([AlertTopic.FENCE])
    clips = [GATE]
    render(<TrackPhotos now={NOW} />)
    await screen.findByRole('button', { name: TrackPhotosWords.SEE })
    await vi.waitFor(() =>
      expect(localStorage.getItem(FENCE_CLIP_SEEN)).toBe('7'),
    )
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens the first clip by itself for a phone that had none to see', async () => {
    vi.mocked(topicsHere).mockResolvedValue([AlertTopic.FENCE])
    const { unmount } = render(<TrackPhotos now={NOW} />)
    await vi.waitFor(() =>
      expect(localStorage.getItem(FENCE_CLIP_SEEN)).toBe('0'),
    )
    unmount()
    clips = [GATE]
    render(<TrackPhotos now={NOW} />)
    expect(await screen.findByLabelText(TrackPhotosWords.CLIP)).toHaveAttribute(
      'src',
      fenceClipVideoPath('7'),
    )
  })

  it('takes no notice of a seen clip that was never listed, from a made-up link', async () => {
    vi.mocked(topicsHere).mockResolvedValue([AlertTopic.FENCE])
    localStorage.setItem(FENCE_CLIP_SEEN, '999999999')
    clips = [GATE]
    render(<TrackPhotos now={NOW} />)
    await vi.waitFor(() =>
      expect(localStorage.getItem(FENCE_CLIP_SEEN)).toBe('7'),
    )
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens a clip by itself only once, even where the phone keeps nothing', async () => {
    vi.mocked(topicsHere).mockResolvedValue([AlertTopic.FENCE])
    localStorage.setItem(FENCE_CLIP_SEEN, '6')
    const keeps = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('full')
      })
    clips = [GATE]
    let looks = 0
    const real = fetch
    vi.stubGlobal('fetch', async (path: string) => {
      if (path === FENCE_CLIPS_PATH) looks++
      return real(path)
    })
    render(<TrackPhotos now={NOW} />)
    await screen.findByLabelText(TrackPhotosWords.CLIP)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(looks).toBeLessThanOrEqual(2)
    keeps.mockRestore()
  })

  it("doesn't ask for clips on a phone without fence alerts", async () => {
    clips = [GATE]
    photos = []
    let clipsAsked = false
    vi.stubGlobal('fetch', async (path: string) => {
      if (path === FENCE_CLIPS_PATH) clipsAsked = true
      return Response.json({ photos: [], clips })
    })
    render(<TrackPhotos now={NOW} />)
    await vi.waitFor(() => expect(topicsHere).toHaveBeenCalled())
    expect(clipsAsked).toBe(false)
    await userEvent.click(
      screen.getByRole('button', { name: TrackPhotosWords.SEE }),
    )
    const pane = screen.getByRole('dialog', { name: TrackPhotosWords.HEADING })
    expect(within(pane).queryByText(TrackPhotosWords.CLIPS)).toBeNull()
  })
})
