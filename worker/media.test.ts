import { beforeEach, describe, expect, it } from 'vitest'
import {
  FILE_NAME_HEADER,
  MAX_FILE_NAME,
  MAX_LIBRARY_BYTES,
  MAX_PHOTO_BYTES,
  MEDIA_PATH,
  MediaKind,
  MediaProblem,
  mediaFilePath,
} from '../shared/media'
import { ApiProblem, handle, type Env } from './api'
import { fakeD1 } from './testing/fakeD1'
import { fakeR2 } from './testing/fakeR2'

const SITE = 'http://localhost:5173'
const NOW = new Date('2026-12-18T18:00:00Z')

let env: Env
let bucket: ReturnType<typeof fakeR2>

beforeEach(() => {
  bucket = fakeR2()
  env = {
    DB: fakeD1(),
    DEV_ADMIN_EMAIL: 'operator@example.com',
    MEDIA: bucket,
  }
})

const call = (path: string, init: RequestInit = {}) =>
  handle(new Request(SITE + path, init), env, {
    now: () => NOW,
    weather: async () => null,
  })

const PHOTO = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3, 4, 5, 6, 7])

const upload = (
  bytes: Uint8Array = PHOTO,
  type = 'image/jpeg',
  name: string | null = 'IMG_0001.JPG',
  headers: Record<string, string> = {},
) =>
  call(MEDIA_PATH, {
    method: 'POST',
    headers: {
      'Content-Type': type,
      'Content-Length': String(bytes.length),
      ...(name === null
        ? {}
        : { [FILE_NAME_HEADER]: encodeURIComponent(name) }),
      ...headers,
    },
    body: bytes,
  })

// The replies, checked by the assertions themselves.
// oxlint-disable-next-line typescript/no-explicit-any
const json = async (response: Response): Promise<any> => response.json()

const library = async () => {
  const response = await call(MEDIA_PATH)
  expect(response.status).toBe(200)
  return (await json(response)).items
}

const describeIt = (id: number, description: unknown) =>
  call(`${MEDIA_PATH}/${id}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ description }),
  })

describe('the photo library (D39)', () => {
  it('keeps a photo the operator adds, and lists it', async () => {
    const response = await upload()
    expect(response.status).toBe(200)
    const { item } = await json(response)
    expect(item).toEqual({
      id: expect.any(Number),
      kind: MediaKind.PHOTO,
      fileName: 'IMG_0001.JPG',
      bytes: PHOTO.length,
      description: '',
      addedAt: NOW.toISOString(),
    })
    expect(await library()).toEqual([item])
    const [stored] = [...bucket.files.values()]
    expect(stored.bytes).toEqual(PHOTO)
    expect(stored.contentType).toBe('image/jpeg')
  })

  it('keeps a clip as a video, and lists the newest first', async () => {
    await upload()
    await upload(new Uint8Array([9, 9, 9]), 'video/quicktime', 'Gate drop.MOV')
    const items = await library()
    expect(items.map((i: { kind: string }) => i.kind)).toEqual([
      MediaKind.VIDEO,
      MediaKind.PHOTO,
    ])
    expect(items[0].fileName).toBe('Gate drop.MOV')
  })

  it('keeps a file without a name, and cuts a long one short', async () => {
    const { item } = await json(await upload(PHOTO, 'image/png', null))
    expect(item.fileName).toBeNull()
    const long = await json(await upload(PHOTO, 'image/png', 'é'.repeat(200)))
    expect(long.item.fileName).toBe('é'.repeat(MAX_FILE_NAME))
    const bad = await upload(PHOTO, 'image/png', null, {
      [FILE_NAME_HEADER]: '%E0%A4%A',
    })
    expect((await json(bad)).item.fileName).toBeNull()
  })

  it("refuses a file it doesn't take, and keeps nothing", async () => {
    const response = await upload(PHOTO, 'text/html')
    expect(response.status).toBe(415)
    expect((await json(response)).error).toBe(MediaProblem.TYPE)
    expect(bucket.files.size).toBe(0)
    expect(await library()).toEqual([])
  })

  it('refuses a photo too big, before reading it', async () => {
    const response = await upload(PHOTO, 'image/jpeg', 'big.jpg', {
      'Content-Length': String(MAX_PHOTO_BYTES + 1),
    })
    expect(response.status).toBe(413)
    expect((await json(response)).error).toBe(MediaProblem.PHOTO_TOO_BIG)
    expect(bucket.files.size).toBe(0)
  })

  it('refuses a file that would take it past its free room', async () => {
    await env.DB.prepare(
      `INSERT INTO media (media_key, kind, content_type, bytes, added_at, added_by)
       VALUES ('library/old', 'video', 'video/mp4', ?, '', '')`,
    )
      .bind(MAX_LIBRARY_BYTES - PHOTO.length + 1)
      .run()
    const response = await upload()
    expect(response.status).toBe(413)
    expect((await json(response)).error).toBe(MediaProblem.FULL)
    expect(bucket.files.size).toBe(0)
    // Right at the limit is fine.
    await env.DB.prepare('UPDATE media SET bytes = bytes - 1').run()
    expect((await upload()).status).toBe(200)
  })

  it('refuses a file sent from another site', async () => {
    const response = await upload(PHOTO, 'image/jpeg', 'x.jpg', {
      Origin: 'https://example.com',
    })
    expect(response.status).toBe(403)
    expect(bucket.files.size).toBe(0)
  })

  it('refuses anyone not signed in to the admin page', async () => {
    delete env.DEV_ADMIN_EMAIL
    for (const response of [
      await upload(),
      await call(MEDIA_PATH),
      await call(mediaFilePath(1)),
    ]) {
      expect(response.status).toBe(403)
      expect((await json(response)).error).toBe(ApiProblem.SIGN_IN)
    }
    expect(bucket.files.size).toBe(0)
  })

  it("says it's off until its storage is turned on", async () => {
    delete env.MEDIA
    const response = await call(MEDIA_PATH)
    expect(response.status).toBe(503)
    expect((await json(response)).error).toBe(MediaProblem.OFF)
  })

  it('saves what the operator says is in it', async () => {
    const { item } = await json(await upload())
    const response = await describeIt(item.id, '  Gate drop, Saturday  ')
    expect(response.status).toBe(200)
    expect((await json(response)).item.description).toBe('Gate drop, Saturday')
    expect((await library())[0].description).toBe('Gate drop, Saturday')
  })

  it("refuses a description too long, or for a file that isn't there", async () => {
    const { item } = await json(await upload())
    const long = await describeIt(item.id, 'x'.repeat(301))
    expect(long.status).toBe(400)
    expect((await json(long)).error).toBe(MediaProblem.DESCRIPTION)
    const gone = await describeIt(item.id + 1, 'Hi')
    expect(gone.status).toBe(404)
    expect((await json(gone)).error).toBe(MediaProblem.NOT_FOUND)
  })

  it('deletes a file and what was known of it', async () => {
    const { item } = await json(await upload())
    await upload()
    const response = await call(`${MEDIA_PATH}/${item.id}`, {
      method: 'DELETE',
    })
    expect(response.status).toBe(200)
    expect((await library()).map((i: { id: number }) => i.id)).not.toContain(
      item.id,
    )
    expect(bucket.files.size).toBe(1)
    const again = await call(`${MEDIA_PATH}/${item.id}`, { method: 'DELETE' })
    expect(again.status).toBe(404)
  })

  it("never gives a new file a deleted one's address", async () => {
    await upload()
    const { item } = await json(await upload())
    await call(`${MEDIA_PATH}/${item.id}`, { method: 'DELETE' })
    const next = await json(await upload())
    expect(next.item.id).toBeGreaterThan(item.id)
  })

  it("says a part past the end of a file can't be sent", async () => {
    const { item } = await json(await upload())
    const response = await call(mediaFilePath(item.id), {
      headers: { Range: `bytes=${PHOTO.length}-` },
    })
    expect(response.status).toBe(416)
    expect(response.headers.get('Content-Range')).toBe(
      `bytes */${PHOTO.length}`,
    )
  })

  it('shows a file as what it is, and never as a page', async () => {
    const { item } = await json(await upload())
    const response = await call(mediaFilePath(item.id))
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe('image/jpeg')
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff')
    expect(response.headers.get('Accept-Ranges')).toBe('bytes')
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PHOTO)
    expect((await call(mediaFilePath(item.id + 1))).status).toBe(404)
  })

  it('sends part of a video, as a phone asks to play it', async () => {
    const clip = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
    const { item } = await json(await upload(clip, 'video/mp4', 'clip.mp4'))
    const part = async (range: string) => {
      const response = await call(mediaFilePath(item.id), {
        headers: { Range: range },
      })
      expect(response.status).toBe(206)
      return {
        range: response.headers.get('Content-Range'),
        length: response.headers.get('Content-Length'),
        bytes: [...new Uint8Array(await response.arrayBuffer())],
      }
    }
    expect(await part('bytes=0-1')).toEqual({
      range: 'bytes 0-1/10',
      length: '2',
      bytes: [0, 1],
    })
    expect(await part('bytes=7-')).toEqual({
      range: 'bytes 7-9/10',
      length: '3',
      bytes: [7, 8, 9],
    })
    expect(await part('bytes=-2')).toEqual({
      range: 'bytes 8-9/10',
      length: '2',
      bytes: [8, 9],
    })
  })
})
