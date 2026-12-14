// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  FILE_NAME_HEADER,
  MEDIA_PATH,
  MediaKind,
  MediaProblem,
  libraryWords,
  mediaFilePath,
  type MediaItem,
} from '../../../shared/media'
import { PhotosTab } from './PhotosTab'
import { PhotosTabWords } from './photosTabWords'

const GATE: MediaItem = {
  id: 2,
  kind: MediaKind.VIDEO,
  fileName: 'gate.MOV',
  bytes: 3 * 1024 * 1024,
  description: 'Gate drop, Saturday',
  addedAt: '2026-12-18T18:00:00.000Z',
}
const BERM: MediaItem = {
  id: 1,
  kind: MediaKind.PHOTO,
  fileName: 'IMG_0001.JPG',
  bytes: 1024 * 1024,
  description: '',
  addedAt: '2026-12-17T18:00:00.000Z',
}

let items: MediaItem[]
let off: boolean
let calls: { method: string; path: string; init: RequestInit }[]

beforeEach(() => {
  items = [GATE, BERM]
  off = false
  calls = []
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET'
    calls.push({ method, path, init })
    if (off) return Response.json({ error: MediaProblem.OFF }, { status: 503 })
    if (method === 'GET') return Response.json({ items })
    if (method === 'POST' && path === MEDIA_PATH) {
      const file = init.body as File
      const item: MediaItem = {
        id: 3,
        kind: file.type.startsWith('video/')
          ? MediaKind.VIDEO
          : MediaKind.PHOTO,
        fileName: file.name,
        bytes: file.size,
        description: '',
        addedAt: '2026-12-19T18:00:00.000Z',
      }
      return Response.json({ item })
    }
    if (method === 'POST') {
      const { description } = JSON.parse(String(init.body))
      return Response.json({ item: { ...BERM, description } })
    }
    return Response.json({ removed: 1 })
  })
})
afterEach(() => vi.unstubAllGlobals())

const cards = () => screen.getAllByRole('article')

describe("the admin center's Photos page (D39)", () => {
  it('shows each photo and video, newest first, with what it holds', async () => {
    render(<PhotosTab />)
    await screen.findAllByRole('article')
    const [video, photo] = cards()
    expect(video.querySelector('video')?.getAttribute('src')).toBe(
      mediaFilePath(GATE.id),
    )
    expect(within(photo).getByRole('img').getAttribute('src')).toBe(
      mediaFilePath(BERM.id),
    )
    expect(
      within(video).getByLabelText(PhotosTabWords.WHATS_IN_IT),
    ).toHaveValue('Gate drop, Saturday')
    expect(
      screen.getByText(
        libraryWords({ photos: 1, videos: 1, bytes: GATE.bytes + BERM.bytes }),
      ),
    ).toBeTruthy()
  })

  it('adds the photos and videos picked, one after another', async () => {
    render(<PhotosTab />)
    await screen.findAllByRole('article')
    const photo = new File([new Uint8Array(10)], 'Berm 2.jpg', {
      type: 'image/jpeg',
    })
    await userEvent.upload(screen.getByLabelText(PhotosTabWords.ADD), [photo])
    expect(await screen.findByText(PhotosTabWords.ADDED(1))).toBeTruthy()
    const sent = calls.find((c) => c.method === 'POST')!
    expect(sent.path).toBe(MEDIA_PATH)
    expect(sent.init.body).toBe(photo)
    const headers = new Headers(sent.init.headers)
    expect(headers.get('Content-Type')).toBe('image/jpeg')
    expect(headers.get(FILE_NAME_HEADER)).toBe('Berm%202.jpg')
    expect(cards()).toHaveLength(3)
    expect(cards()[0].querySelector('img')?.getAttribute('src')).toBe(
      mediaFilePath(3),
    )
  })

  it("says which files it couldn't take, without sending them", async () => {
    render(<PhotosTab />)
    await screen.findAllByRole('article')
    const page = new File(['<p>'], 'page.html', { type: 'text/html' })
    fireEvent.change(screen.getByLabelText(PhotosTabWords.ADD), {
      target: { files: [page] },
    })
    expect(
      await screen.findByText(`page.html: ${MediaProblem.TYPE}`),
    ).toBeTruthy()
    expect(calls.filter((c) => c.method === 'POST')).toEqual([])
  })

  it('saves what a photo holds', async () => {
    render(<PhotosTab />)
    await screen.findAllByRole('article')
    const photo = cards()[1]
    const save = within(photo).getByRole('button', {
      name: PhotosTabWords.SAVE,
    })
    expect(save).toBeDisabled()
    await userEvent.type(
      within(photo).getByLabelText(PhotosTabWords.WHATS_IN_IT),
      'Big berm',
    )
    await userEvent.click(save)
    expect(await within(photo).findByText(PhotosTabWords.SAVED)).toBeTruthy()
    const sent = calls.find((c) => c.method === 'POST')!
    expect(sent.path).toBe(`${MEDIA_PATH}/${BERM.id}`)
    expect(JSON.parse(String(sent.init.body))).toEqual({
      description: 'Big berm',
    })
    expect(save).toBeDisabled()
  })

  it('deletes only when asked twice', async () => {
    render(<PhotosTab />)
    await screen.findAllByRole('article')
    const photo = cards()[1]
    await userEvent.click(
      within(photo).getByRole('button', { name: PhotosTabWords.DELETE }),
    )
    expect(calls.filter((c) => c.method === 'DELETE')).toEqual([])
    await userEvent.click(
      within(photo).getByRole('button', { name: PhotosTabWords.KEEP }),
    )
    await userEvent.click(
      within(photo).getByRole('button', { name: PhotosTabWords.DELETE }),
    )
    await userEvent.click(
      within(photo).getByRole('button', {
        name: PhotosTabWords.DELETE_FOR_GOOD,
      }),
    )
    await vi.waitFor(() => expect(cards()).toHaveLength(1))
    expect(calls.filter((c) => c.method === 'DELETE')).toEqual([
      expect.objectContaining({ path: `${MEDIA_PATH}/${BERM.id}` }),
    ])
  })

  it("says so when the library isn't turned on", async () => {
    off = true
    render(<PhotosTab />)
    expect(await screen.findByText(MediaProblem.OFF)).toBeTruthy()
    expect(screen.queryByLabelText(PhotosTabWords.ADD)).toBeNull()
  })

  it('says when there is nothing yet', async () => {
    items = []
    render(<PhotosTab />)
    expect(await screen.findByText(PhotosTabWords.NONE)).toBeTruthy()
  })
})
