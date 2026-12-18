/**
 * The newest fence clip this phone has seen (D47), so a clip that came
 * while the site was closed opens once, by itself, and only once.
 */
const SEEN_KEY = 'fence-clip-seen'

/** The newest clip seen here; null before any. */
export function fenceClipSeen(): number | null {
  try {
    const seen = Number(localStorage.getItem(SEEN_KEY))
    return Number.isInteger(seen) && seen > 0 ? seen : null
  } catch {
    return null
  }
}

/** Notes a clip as seen, never going back to an older one. */
export function seeFenceClip(id: number) {
  try {
    if (id > (fenceClipSeen() ?? 0)) localStorage.setItem(SEEN_KEY, String(id))
  } catch {
    // Without storage, a clip may open by itself again: no harm.
  }
}

export const FENCE_CLIP_SEEN = SEEN_KEY
