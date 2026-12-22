import { isClipId, isLaterClip } from '../shared/fence'

/**
 * The newest fence clip this phone has seen (D47), so a clip that came
 * while the site was closed opens once, by itself, and only once. '0' means
 * the phone looked and there was none yet. Blink's numbers are kept as
 * their digits: too long for a JavaScript number.
 */
const SEEN_KEY = 'fence-clip-seen'

/** The newest clip seen here; null before the phone first looked. */
export function fenceClipSeen(): string | null {
  try {
    const kept = localStorage.getItem(SEEN_KEY)
    return kept !== null && isClipId(kept) ? kept : null
  } catch {
    return null
  }
}

/** Notes what's seen; `exactly` sets it even lower (one never listed). */
export function seeFenceClip(id: string, { exactly = false } = {}) {
  try {
    const seen = fenceClipSeen()
    if (exactly || seen === null || isLaterClip(id, seen))
      localStorage.setItem(SEEN_KEY, id)
  } catch {
    // Without storage, the page itself stops a clip opening twice.
  }
}

export const FENCE_CLIP_SEEN = SEEN_KEY

/**
 * Said on the window, with the clip's number, when a tapped fence alert
 * shows its clip on a page already open: a photos pane that opened the
 * same clip by itself gives way, so it isn't shown twice (review,
 * 2026-12-22).
 */
export const FENCE_CLIP_SHOWN_EVENT = 'fence-clip-shown'
