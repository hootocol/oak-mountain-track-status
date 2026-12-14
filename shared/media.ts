import { ADMIN_API } from './adminApp'
/**
 * The photo library (D39): the operator's photos and short clips of the track,
 * kept for the track's posts. Admin only: nothing in it is public until a post
 * the operator approves puts it up.
 */

/** Where the admin page lists, adds, describes and deletes them. */
export const MEDIA_PATH = `${ADMIN_API}/media`

/** One item in the library, to describe or delete it. */
export const mediaItemPath = (id: number) => `${MEDIA_PATH}/${id}`
/** One file's own address, for showing it on the admin page. */
export const mediaFilePath = (id: number) => `${mediaItemPath(id)}/file`

/** Sends a file's name along with its bytes, encoded. */
export const FILE_NAME_HEADER = 'X-File-Name'

export const MediaKind = { PHOTO: 'photo', VIDEO: 'video' } as const
export type MediaKind = (typeof MediaKind)[keyof typeof MediaKind]

/**
 * What it takes: what phones make. An iPhone sends its photos as JPEG when
 * they're picked in a browser.
 */
const KINDS: ReadonlyMap<string, MediaKind> = new Map([
  ['image/jpeg', MediaKind.PHOTO],
  ['image/png', MediaKind.PHOTO],
  ['video/mp4', MediaKind.VIDEO],
  ['video/quicktime', MediaKind.VIDEO],
])

/** The file types it takes, for the file picker. */
export const MEDIA_ACCEPT = [...KINDS.keys()].join(',')

const MB = 1024 * 1024

export const MAX_PHOTO_BYTES = 20 * MB
/** Cloudflare takes at most 100 MB in one request. */
export const MAX_VIDEO_BYTES = 90 * MB
/** Inside the 10 GB Cloudflare stores free, with room left for graphics. */
export const MAX_LIBRARY_BYTES = 9 * 1024 * MB

/** What's in it, in the operator's words: characters, at most. */
export const MAX_DESCRIPTION = 300

/** File names kept: characters, at most. */
export const MAX_FILE_NAME = 120

export interface MediaItem {
  id: number
  kind: MediaKind
  /** The name it had on the phone or computer, if sent. */
  fileName: string | null
  bytes: number
  /** What's in it, in the operator's words; empty until said. */
  description: string
  /** When it was added, an ISO instant. */
  addedAt: string
}

export interface MediaLibrary {
  items: MediaItem[]
}

export const MediaProblem = {
  OFF: "The photo library isn't turned on yet.",
  TYPE: 'Add photos as JPEG or PNG, and videos as MP4 or MOV.',
  EMPTY: 'That file is empty.',
  PHOTO_TOO_BIG: 'Photos can be up to 20 MB.',
  VIDEO_TOO_BIG:
    'Videos can be up to 90 MB: about a minute, filmed at 1080p. Trim it, or film at 1080p.',
  FULL: "The library is full. Delete some photos or videos first: it stays inside Cloudflare's free storage.",
  DESCRIPTION: `Keep it under ${MAX_DESCRIPTION} characters.`,
  NOT_FOUND: "That photo or video isn't in the library.",
} as const

/** A file's kind by its type, or null when the library doesn't take it. */
export function kindOf(contentType: string): MediaKind | null {
  return KINDS.get(contentType.split(';')[0].trim().toLowerCase()) ?? null
}

/** What's wrong with a file to add, if anything. */
export function uploadProblem(contentType: string, bytes: number) {
  const kind = kindOf(contentType)
  if (kind === null) return MediaProblem.TYPE
  if (!(bytes > 0)) return MediaProblem.EMPTY
  if (kind === MediaKind.PHOTO && bytes > MAX_PHOTO_BYTES) {
    return MediaProblem.PHOTO_TOO_BIG
  }
  if (kind === MediaKind.VIDEO && bytes > MAX_VIDEO_BYTES) {
    return MediaProblem.VIDEO_TOO_BIG
  }
  return null
}

/** What's wrong with what the operator says is in it, if anything. */
export function descriptionProblem(description: unknown) {
  return typeof description === 'string' &&
    description.length <= MAX_DESCRIPTION
    ? null
    : MediaProblem.DESCRIPTION
}

const amount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 })

/** A size, in MB, or GB from 1 GB. */
export function sizeWords(bytes: number) {
  return bytes >= 1024 * MB
    ? `${amount.format(bytes / (1024 * MB))} GB`
    : `${amount.format(bytes / MB)} MB`
}

const counted = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

/** What the library holds, and how much of its room. */
export function libraryWords({
  photos,
  videos,
  bytes,
}: {
  photos: number
  videos: number
  bytes: number
}) {
  if (photos + videos === 0) return 'Nothing yet.'
  const what = [
    ...(photos ? [counted(photos, 'photo')] : []),
    ...(videos ? [counted(videos, 'video')] : []),
  ].join(' and ')
  return `${what}, ${sizeWords(bytes)} of ${sizeWords(MAX_LIBRARY_BYTES)}`
}
