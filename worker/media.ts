import { Header } from '../shared/http'
import {
  MAX_FILE_NAME,
  MAX_LIBRARY_BYTES,
  MediaProblem,
  kindOf,
  type MediaItem,
  type MediaLibrary,
} from '../shared/media'
import type { Env } from './api'

/** Each file's row, as the admin page reads it. */
const ITEM = `id, kind, file_name AS fileName, bytes, description,
  added_at AS addedAt`

/** The library, newest first. */
export async function mediaLibrary(env: Env): Promise<MediaLibrary> {
  const { results } = await env.DB.prepare(
    `SELECT ${ITEM} FROM media ORDER BY id DESC`,
  ).all<MediaItem>()
  return { items: results }
}

/** A file's name as sent (encoded), cut short; null when there's none to read. */
export function fileNameOf(sent: string | null): string | null {
  if (sent === null) return null
  try {
    const name = Array.from(decodeURIComponent(sent).trim())
      .slice(0, MAX_FILE_NAME)
      .join('')
    return name === '' ? null : name
  } catch {
    return null
  }
}

/**
 * Keeps a file the operator adds (its type and size already checked), or
 * says the library is full: it stays inside Cloudflare's free storage.
 */
export async function addMedia(
  env: Env,
  bucket: R2Bucket,
  file: {
    now: Date
    email: string
    contentType: string
    bytes: number
    body: ReadableStream
    fileName: string | null
  },
): Promise<MediaItem | typeof MediaProblem.FULL> {
  // Checked before the file is kept, so two at once could pass it together:
  // the admin page adds one at a time, and the free room has 1 GB to spare.
  const held = await env.DB.prepare(
    'SELECT COALESCE(SUM(bytes), 0) AS bytes FROM media',
  ).first<{ bytes: number }>()
  if (Number(held?.bytes ?? 0) + file.bytes > MAX_LIBRARY_BYTES) {
    return MediaProblem.FULL
  }
  const key = `library/${crypto.randomUUID()}`
  const contentType = file.contentType.split(';')[0].trim().toLowerCase()
  const stored = await bucket.put(key, file.body, {
    httpMetadata: { contentType },
  })
  try {
    const item = await env.DB.prepare(
      `INSERT INTO media
         (media_key, kind, content_type, bytes, file_name, added_at, added_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       RETURNING ${ITEM}`,
    )
      .bind(
        key,
        kindOf(contentType),
        contentType,
        stored?.size ?? file.bytes,
        file.fileName,
        file.now.toISOString(),
        file.email,
      )
      .first<MediaItem>()
    return item!
  } catch (error) {
    // Nothing left behind that the library doesn't know of.
    await bucket.delete(key)
    throw error
  }
}

/** Saves what's in a file, in the operator's words; null when it isn't there. */
export async function describeMedia(
  env: Env,
  id: number,
  description: string,
): Promise<MediaItem | null> {
  return env.DB.prepare(
    `UPDATE media SET description = ? WHERE id = ? RETURNING ${ITEM}`,
  )
    .bind(description.trim(), id)
    .first<MediaItem>()
}

/** Deletes a file and what was known of it; false when it isn't there. */
export async function removeMedia(env: Env, bucket: R2Bucket, id: number) {
  const row = await env.DB.prepare(
    'DELETE FROM media WHERE id = ? RETURNING media_key AS key',
  )
    .bind(id)
    .first<{ key: string }>()
  if (row === null) return false
  await bucket.delete(row.key)
  return true
}

/**
 * A file, for the admin page, or the part a phone asks for to play a video;
 * null when it isn't there.
 */
export async function mediaFile(
  env: Env,
  bucket: R2Bucket,
  id: number,
  request: Request,
): Promise<Response | null> {
  const row = await env.DB.prepare(
    `SELECT media_key AS key, content_type AS type, bytes
     FROM media WHERE id = ?`,
  )
    .bind(id)
    .first<{ key: string; type: string; bytes: number }>()
  if (row === null) return null
  // R2 refuses a part that starts past the end: say so, as HTTP does.
  const from = /^bytes=(\d+)-/.exec(request.headers.get('Range') ?? '')
  if (from && Number(from[1]) >= row.bytes) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${row.bytes}` },
    })
  }
  const object = await bucket.get(row.key, { range: request.headers })
  if (object === null) return null
  const headers = new Headers({
    [Header.CONTENT_TYPE]: row.type,
    // Only ever shown as what it is: never read as a page.
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
    // A file never changes under its address (ids aren't reused); only this
    // browser keeps it.
    [Header.CACHE_CONTROL]: 'private, max-age=86400',
  })
  const range = request.headers.has('Range') ? object.range : undefined
  if (range === undefined) {
    headers.set(Header.CONTENT_LENGTH, String(object.size))
    return new Response(object.body, { headers })
  }
  const start =
    'suffix' in range
      ? Math.max(0, object.size - range.suffix)
      : (range.offset ?? 0)
  const end =
    'suffix' in range || range.length === undefined
      ? object.size - 1
      : Math.min(object.size - 1, start + range.length - 1)
  headers.set('Content-Range', `bytes ${start}-${end}/${object.size}`)
  headers.set(Header.CONTENT_LENGTH, String(end - start + 1))
  return new Response(object.body, { status: 206, headers })
}
