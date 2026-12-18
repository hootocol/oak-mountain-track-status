/**
 * The newest fence clip this phone has seen (D47), so a clip that came
 * while the site was closed opens once, by itself, and only once. 0 means
 * the phone looked and there was none yet.
 */
const SEEN_KEY = 'fence-clip-seen'

/** The newest clip seen here; null before the phone first looked. */
export function fenceClipSeen(): number | null {
  try {
    const kept = localStorage.getItem(SEEN_KEY)
    const seen = Number(kept)
    return kept !== null && Number.isInteger(seen) && seen >= 0 ? seen : null
  } catch {
    return null
  }
}

/** Notes what's seen; `exactly` sets it even lower (one never listed). */
export function seeFenceClip(id: number, { exactly = false } = {}) {
  try {
    if (exactly || id > (fenceClipSeen() ?? -1))
      localStorage.setItem(SEEN_KEY, String(id))
  } catch {
    // Without storage, the page itself stops a clip opening twice.
  }
}

export const FENCE_CLIP_SEEN = SEEN_KEY
