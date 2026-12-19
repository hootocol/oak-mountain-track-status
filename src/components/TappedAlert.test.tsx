// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { StrictMode } from 'react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { WHATS_NEW_URL } from '../../shared/releases'
import { FENCE_CLIP_PARAM } from '../../shared/alerts'
import { fenceClipVideoPath } from '../../shared/fence'
import { ALERT_WORDS_CACHE, alertWordsKey } from '../tappedAlert'
import { SheetWords } from './sheetWords'
import { TappedAlert } from './TappedAlert'
import { OPEN_WHATS_NEW_EVENT } from './whatsNewWords'
import { TappedAlertWords } from './tappedAlertWords'
import { FenceClipWords } from './fenceClipWords'

const LONG = {
  title: "Something's new on the site",
  body: "Ask Moto now reads like a text conversation: your questions on the right, Moto's answers on the left, and follow-ups flow on below, so it's easy to see what you already asked. Open the site to see what else is new.",
}

/** The words the service worker kept for tapped alerts, by key. */
let kept: Map<string, string>
/** The page's way to hear from the service worker. */
let hear: ((event: { data: unknown }) => void) | null

beforeEach(() => {
  kept = new Map()
  hear = null
  vi.stubGlobal('caches', {
    open: vi.fn(async (name: string) => {
      expect(name).toBe(ALERT_WORDS_CACHE)
      return {
        match: async (key: string) =>
          kept.has(key) ? new Response(kept.get(key)) : undefined,
        delete: async (key: string) => kept.delete(key),
      }
    }),
  })
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      addEventListener: (type: string, listener: typeof hear) => {
        if (type === 'message') hear = listener
      },
      removeEventListener: () => {},
    },
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
  history.replaceState(null, '', '/')
})

const keep = (id: string, words: object) =>
  kept.set(alertWordsKey(id), JSON.stringify(words))

describe('a tapped fence alert (D47)', () => {
  const FENCE = {
    title: "Someone's at the track",
    body: 'The Gate camera recorded motion at 11:40 pm, after hours. Tap to see the clip.',
  }

  it('shows the camera clip with the alert, and takes it out of the address', async () => {
    keep('k2', FENCE)
    history.replaceState(null, '', `/?${FENCE_CLIP_PARAM}=7#alert=k2`)
    render(<TappedAlert />)
    const shown = await screen.findByRole('dialog', {
      name: TappedAlertWords.ALERT,
    })
    expect(shown).toHaveTextContent(FENCE.title)
    const clip = screen.getByLabelText(FenceClipWords.CLIP)
    expect(clip).toHaveAttribute('src', fenceClipVideoPath('7'))
    expect(location.search).toBe('')
    expect(location.hash).toBe('')
  })

  it("shows the clip even when the alert's words were lost", async () => {
    history.replaceState(null, '', `/?${FENCE_CLIP_PARAM}=8`)
    render(<TappedAlert />)
    await screen.findByRole('dialog', { name: TappedAlertWords.ALERT })
    expect(screen.getByLabelText(FenceClipWords.CLIP)).toHaveAttribute(
      'src',
      fenceClipVideoPath('8'),
    )
  })

  it('ignores a clip number that is not one', () => {
    history.replaceState(null, '', `/?${FENCE_CLIP_PARAM}=x1`)
    render(<TappedAlert />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('a tapped alert, whole (user, 2026-12-17)', () => {
  it('shows the whole alert a tap opened, and takes its name out of the address', async () => {
    keep('k1', LONG)
    history.replaceState(null, '', '/schedule#alert=k1')
    render(<TappedAlert />)
    // In a popup over the page, sized to its words (user, 2026-12-18).
    const shown = await screen.findByRole('dialog', {
      name: TappedAlertWords.ALERT,
    })
    expect(shown).toHaveTextContent(LONG.title)
    expect(shown).toHaveTextContent(LONG.body)
    expect(location.pathname).toBe('/schedule')
    expect(location.hash).toBe('')
    expect(
      screen.queryByRole('link', { name: TappedAlertWords.WHATS_NEW }),
    ).not.toBeInTheDocument()
  })

  it("shows it when its effects run twice, as React's StrictMode does", async () => {
    keep('k1', LONG)
    history.replaceState(null, '', '/#alert=k1')
    render(
      <StrictMode>
        <TappedAlert />
      </StrictMode>,
    )
    expect(await screen.findByText(LONG.body)).toBeInTheDocument()
  })

  it("shows a release alert as a Feature alert, with a link to what's new (user, 2026-12-18)", async () => {
    keep('k1', LONG)
    history.replaceState(null, '', `${WHATS_NEW_URL}#alert=k1`)
    render(<TappedAlert />)
    const shown = await screen.findByRole('dialog', {
      name: TappedAlertWords.FEATURE,
    })
    expect(shown).toHaveTextContent(LONG.body)
    const link = screen.getByRole('link', { name: TappedAlertWords.WHATS_NEW })
    expect(link).toHaveAttribute('href', WHATS_NEW_URL)
    expect(location.hash).toBe('')
  })

  it('heads a later alert by what it is, not by the one that opened the page', async () => {
    keep('k1', LONG)
    keep('k2', { title: 'The track is closed', body: "It's wet." })
    history.replaceState(null, '', `${WHATS_NEW_URL}#alert=k1`)
    render(<TappedAlert />)
    await screen.findByRole('dialog', { name: TappedAlertWords.FEATURE })
    await userEvent.click(
      screen.getByRole('button', { name: SheetWords.CLOSE }),
    )
    await act(async () => hear?.({ data: { type: 'alert', id: 'k2' } }))
    const later = await screen.findByRole('dialog', {
      name: TappedAlertWords.ALERT,
    })
    expect(later).toHaveTextContent("It's wet.")
    expect(
      screen.queryByRole('link', { name: TappedAlertWords.WHATS_NEW }),
    ).not.toBeInTheDocument()
  })

  it("opens what's new in its place from the link, without leaving the page", async () => {
    keep('k1', LONG)
    history.replaceState(null, '', `${WHATS_NEW_URL}#alert=k1`)
    const asked = vi.fn((event: Event) => event.preventDefault())
    window.addEventListener(OPEN_WHATS_NEW_EVENT, asked)
    render(<TappedAlert />)
    await userEvent.click(
      await screen.findByRole('link', { name: TappedAlertWords.WHATS_NEW }),
    )
    window.removeEventListener(OPEN_WHATS_NEW_EVENT, asked)
    expect(asked).toHaveBeenCalledOnce()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it("opens what's new when a release alert's words can't be found", async () => {
    history.replaceState(null, '', `${WHATS_NEW_URL}#alert=gone`)
    const asked = vi.fn()
    window.addEventListener(OPEN_WHATS_NEW_EVENT, asked)
    render(<TappedAlert />)
    await act(async () => {})
    window.removeEventListener(OPEN_WHATS_NEW_EVENT, asked)
    expect(asked).toHaveBeenCalledOnce()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('goes when dismissed', async () => {
    keep('k1', LONG)
    history.replaceState(null, '', '/#alert=k1')
    render(<TappedAlert />)
    await screen.findByText(LONG.body)
    // The X every popup on the site closes with.
    await userEvent.click(
      screen.getByRole('button', { name: SheetWords.CLOSE }),
    )
    expect(screen.queryByText(LONG.body)).not.toBeInTheDocument()
  })

  it('shows an alert tapped while the site is already open', async () => {
    keep('k2', { title: 'The track is closed', body: "It's wet." })
    render(<TappedAlert />)
    await act(async () => hear?.({ data: { type: 'alert', id: 'k2' } }))
    expect(await screen.findByText("It's wet.")).toBeInTheDocument()
  })

  it('shows nothing for a name no tap kept, so a made-up link puts no words on the site', async () => {
    history.replaceState(null, '', '/#alert=made-up')
    render(<TappedAlert />)
    await act(async () => {})
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows nothing, and breaks nothing, where the browser keeps no caches', async () => {
    vi.stubGlobal('caches', undefined)
    history.replaceState(null, '', '/#alert=k1')
    render(<TappedAlert />)
    await act(async () => {})
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
