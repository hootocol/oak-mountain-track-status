// @vitest-environment jsdom
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  SIGN,
  SIGN_ADDRESS,
  SIGN_FONTS,
  SIGN_URL,
  SignWords,
  qrCode,
} from '../../volunteerSign'
import { openAllSections } from '../../test/openSections'
import { PRINT_SIGN_CLASS, VolunteerSign } from './VolunteerSign'
import { VolunteerSignWords as W } from './volunteerSignWords'

/** An image that loads at once, as jsdom's never do. */
class LoadingImage {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  set src(_: string) {
    queueMicrotask(() => this.onload?.())
  }
}

beforeEach(() => openAllSections())
afterEach(() => vi.unstubAllGlobals())

describe('the volunteer sign on the admin page (user, 2026-12-31)', () => {
  it('shows the sign as it prints: logo, heading, code and the lines under it', () => {
    render(<VolunteerSign />)
    const sign = screen.getByRole('figure', { name: W.TITLE })
    expect(within(sign).getByRole('img', { name: SignWords.LOGO })).toBeTruthy()
    // Under the section's own heading, not a second page title.
    expect(within(sign).getByRole('heading', { level: 3 })).toHaveTextContent(
      SignWords.HEADING.join(' '),
    )
    const code = within(sign).getByRole('img', { name: SignWords.CODE })
    // The light border a phone needs round the code, in print as well.
    const span = qrCode(SIGN_URL).size + 2 * SIGN.QUIET
    expect(code.getAttribute('viewBox')).toBe(
      `${-SIGN.QUIET} ${-SIGN.QUIET} ${span} ${span}`,
    )
    expect(within(sign).getByText(SignWords.SCAN)).toBeTruthy()
    expect(within(sign).getByText(SIGN_ADDRESS)).toBeTruthy()
  })

  it('prints the sign alone, and puts the page back on leaving it', async () => {
    const print = vi.fn(() => {
      // Mid-print: the sign, and only it, is on the page to print.
      expect(document.documentElement).toHaveClass(PRINT_SIGN_CLASS)
      const page = document.body.querySelector(':scope > .sign-print')
      expect(page).not.toBeNull()
      expect(page).toHaveTextContent(SignWords.SCAN)
    })
    vi.stubGlobal('print', print)
    const user = userEvent.setup()
    const { unmount } = render(<VolunteerSign />)
    await user.click(screen.getByRole('button', { name: W.PRINT }))
    expect(print).toHaveBeenCalledOnce()
    // An iPhone prints after print() returns, and may say it's done, or
    // see a tap, before it has: the sign stays ready until the page goes.
    act(() => {
      window.dispatchEvent(new Event('afterprint'))
      window.dispatchEvent(new Event('pointerdown'))
    })
    expect(document.documentElement).toHaveClass(PRINT_SIGN_CLASS)
    expect(document.body.querySelector(':scope > .sign-print')).not.toBeNull()
    unmount()
    expect(document.documentElement).not.toHaveClass(PRINT_SIGN_CLASS)
    expect(document.body.querySelector(':scope > .sign-print')).toBeNull()
  })

  it('prints again at every press, from the keyboard too', async () => {
    const print = vi.fn()
    vi.stubGlobal('print', print)
    const user = userEvent.setup()
    render(<VolunteerSign />)
    const button = screen.getByRole('button', { name: W.PRINT })
    await user.click(button)
    expect(document.documentElement).toHaveClass(PRINT_SIGN_CLASS)
    await user.keyboard('{Enter}')
    expect(print).toHaveBeenCalledTimes(2)
    await user.click(button)
    expect(print).toHaveBeenCalledTimes(3)
  })

  it('downloads the sign as a picture, three times sharper than the page', async () => {
    vi.stubGlobal('Image', LoadingImage)
    // The fonts, loaded before anything is drawn.
    const steps: string[] = []
    const load = vi.fn(async (font: string) => {
      // A turn longer than the logo, as fonts from the network are.
      await new Promise((done) => setTimeout(done, 0))
      steps.push(`loaded ${font}`)
      return []
    })
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { load },
    })
    const drawn: { width: number; texts: string[] } = { width: 0, texts: [] }
    const context = new Proxy(
      {},
      {
        get: (_, name) =>
          name === 'fillText'
            ? (text: string) => drawn.texts.push(text)
            : () => undefined,
        set: () => true,
      },
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      function (this: HTMLCanvasElement) {
        steps.push('drawn')
        drawn.width = this.width
        return context as unknown as CanvasRenderingContext2D
      } as unknown as HTMLCanvasElement['getContext'],
    )
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
      (done: BlobCallback) => done(new Blob(['png'], { type: 'image/png' })),
    )
    let pictures = 0
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL: vi.fn(() => `blob:sign-${++pictures}`),
      revokeObjectURL,
    })
    let saved: { href: string; download: string } | null = null
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved = { href: this.href, download: this.download }
    })
    const user = userEvent.setup()
    render(<VolunteerSign />)
    await user.click(screen.getByRole('button', { name: W.DOWNLOAD }))
    await waitFor(() => expect(saved).not.toBeNull())
    expect(saved).toEqual({ href: 'blob:sign-1', download: W.FILE })
    expect(drawn.width).toBe(816 * 3)
    expect(drawn.texts).toContain(SIGN_ADDRESS)
    expect(steps).toEqual([
      ...SIGN_FONTS.map((font) => `loaded ${font}`),
      'drawn',
    ])
    expect(screen.getByRole('button', { name: W.DOWNLOAD })).toBeEnabled()
    // The picture stays until the next download: iPhone Safari asks first
    // and fetches it only once the download is allowed.
    expect(revokeObjectURL).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: W.DOWNLOAD }))
    await waitFor(() => expect(saved?.href).toBe('blob:sign-2'))
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:sign-1')
    delete (document as { fonts?: unknown }).fonts
  })

  it("says so when the picture can't be made", async () => {
    vi.stubGlobal('Image', LoadingImage)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const user = userEvent.setup()
    render(<VolunteerSign />)
    await user.click(screen.getByRole('button', { name: W.DOWNLOAD }))
    expect(await screen.findByRole('alert')).toHaveTextContent(W.FAILED)
    expect(screen.getByRole('button', { name: W.DOWNLOAD })).toBeEnabled()
  })
})
