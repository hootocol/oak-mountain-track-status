import { describe, expect, it } from 'vitest'
import {
  MAX_DESCRIPTION,
  MAX_LIBRARY_BYTES,
  MAX_PHOTO_BYTES,
  MAX_VIDEO_BYTES,
  MediaKind,
  MediaProblem,
  descriptionProblem,
  kindOf,
  libraryWords,
  mediaFilePath,
  uploadProblem,
} from './media'

const MB = 1024 * 1024

describe("the photo library's files (D39)", () => {
  it('takes the photos and clips phones make', () => {
    expect(kindOf('image/jpeg')).toBe(MediaKind.PHOTO)
    expect(kindOf('image/png')).toBe(MediaKind.PHOTO)
    expect(kindOf('video/mp4')).toBe(MediaKind.VIDEO)
    expect(kindOf('video/quicktime')).toBe(MediaKind.VIDEO)
    expect(kindOf('image/jpeg; charset=binary')).toBe(MediaKind.PHOTO)
  })

  it('refuses anything else', () => {
    expect(kindOf('image/heic')).toBeNull()
    expect(kindOf('text/html')).toBeNull()
    expect(kindOf('')).toBeNull()
    expect(uploadProblem('image/svg+xml', 10)).toBe(MediaProblem.TYPE)
  })

  it('keeps a photo to 20 MB and a clip to what one upload can carry', () => {
    expect(uploadProblem('image/jpeg', MAX_PHOTO_BYTES)).toBeNull()
    expect(uploadProblem('image/jpeg', MAX_PHOTO_BYTES + 1)).toBe(
      MediaProblem.PHOTO_TOO_BIG,
    )
    expect(uploadProblem('video/mp4', MAX_VIDEO_BYTES)).toBeNull()
    expect(uploadProblem('video/mp4', MAX_VIDEO_BYTES + 1)).toBe(
      MediaProblem.VIDEO_TOO_BIG,
    )
    // Cloudflare takes at most 100 MB in one request.
    expect(MAX_VIDEO_BYTES).toBeLessThan(100 * 1000 * 1000)
    expect(MAX_PHOTO_BYTES).toBe(20 * MB)
  })

  it('refuses an empty file', () => {
    expect(uploadProblem('image/jpeg', 0)).toBe(MediaProblem.EMPTY)
  })

  it('stays inside free storage', () => {
    // Cloudflare's R2 stores 10 GB a month free; cards need room too.
    expect(MAX_LIBRARY_BYTES).toBeLessThan(10 * 1000 * 1000 * 1000)
  })

  it('checks what the operator says is in it', () => {
    expect(descriptionProblem('Gate drop, Saturday')).toBeNull()
    expect(descriptionProblem('')).toBeNull()
    expect(descriptionProblem('x'.repeat(MAX_DESCRIPTION))).toBeNull()
    expect(descriptionProblem('x'.repeat(MAX_DESCRIPTION + 1))).toBe(
      MediaProblem.DESCRIPTION,
    )
    expect(descriptionProblem(42)).toBe(MediaProblem.DESCRIPTION)
  })

  it("has each file's own address under the admin API", () => {
    expect(mediaFilePath(7)).toBe('/admin/api/media/7/file')
  })

  it('counts what the library holds in plain words', () => {
    expect(libraryWords({ photos: 0, videos: 0, bytes: 0 })).toBe(
      'Nothing yet.',
    )
    expect(libraryWords({ photos: 1, videos: 0, bytes: 3 * MB })).toBe(
      `1 photo, 3 MB of ${MAX_LIBRARY_BYTES / 1024 ** 3} GB`,
    )
    expect(
      libraryWords({ photos: 12, videos: 2, bytes: 1.5 * 1024 * MB }),
    ).toBe(`12 photos and 2 videos, 1.5 GB of 9 GB`)
    expect(libraryWords({ photos: 0, videos: 1, bytes: 512 * 1024 })).toBe(
      '1 video, 0.5 MB of 9 GB',
    )
  })
})
