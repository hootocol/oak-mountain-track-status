import { useEffect, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import {
  SIGN,
  SIGN_ADDRESS,
  SIGN_FONTS,
  SignColor,
  SignWords,
  drawSign,
  qrCode,
  qrPath,
  SIGN_URL,
} from '../../volunteerSign'
import { AdminSection } from './AdminSection'
import { AdminSectionId } from './sectionKey'
import { VolunteerSignWords as W } from './volunteerSignWords'

/** On the page while printing: only the sign is printed. */
export const PRINT_SIGN_CLASS = 'print-sign'
/** The download is three times the page's CSS size: 300 dots an inch. */
const DOWNLOAD_SCALE = 3
const LOGO = '/logo.svg'

/** A size on the sign, as a share of its width, so it scales as one. */
const at = (px: number) => `${(px / SIGN.WIDTH) * 100}cqw`

/**
 * The printable volunteer sign (user, 2026-12-31: "A printable sign on the
 * admin page... formatted to look like the app and the QR code needs to
 * be large and the text needs to be large"), as the mockup agreed: shown
 * here, printed on one letter page, or downloaded as a picture.
 */
export function VolunteerSign() {
  // Each press of Print is a new print; 0 is none yet.
  const [print, setPrint] = useState(0)
  const [making, setMaking] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (print === 0) return
    const root = document.documentElement
    root.classList.add(PRINT_SIGN_CLASS)
    // Kept until the page goes, not taken off when the browser says it's
    // done: an iPhone prints after print() returns, and may say so, or see
    // a tap, before it has. It changes nothing on screen (admin-sign.css).
    window.print()
    return () => root.classList.remove(PRINT_SIGN_CLASS)
  }, [print])

  const download = async () => {
    setMaking(true)
    setFailed(false)
    try {
      await saveSign()
    } catch {
      setFailed(true)
    } finally {
      setMaking(false)
    }
  }

  return (
    <AdminSection
      id={AdminSectionId.VOLUNTEER_SIGN}
      title={W.TITLE}
      summary={W.SUMMARY}
      className="volunteer-sign"
    >
      <p className="muted">{W.INTRO}</p>
      <figure className="sign-preview" aria-label={W.TITLE}>
        <SignPage />
      </figure>
      <div className="volunteer-sign__actions">
        <button
          type="button"
          className="button"
          onClick={() => setPrint((n) => n + 1)}
        >
          {W.PRINT}
        </button>
        <button
          type="button"
          className="button button--quiet"
          disabled={making}
          onClick={() => void download()}
        >
          {making ? W.MAKING : W.DOWNLOAD}
        </button>
      </div>
      {failed && (
        <p className="error" role="alert">
          {W.FAILED}
        </p>
      )}
      <p className="muted">{W.HINT}</p>
      {print > 0 &&
        createPortal(
          <div className="sign-print" aria-hidden="true">
            <SignPage />
          </div>,
          document.body,
        )}
    </AdminSection>
  )
}

/** The sign, sized to whatever holds it: the card here, the page in print. */
function SignPage() {
  const { size, dark } = qrCode(SIGN_URL)
  const span = size + 2 * SIGN.QUIET
  const style = {
    '--sign-pine': SignColor.PINE,
    '--sign-plate': SignColor.PLATE,
    padding: `${at(SIGN.PAD_TOP)} 0 ${at(SIGN.PAD_BOTTOM)}`,
  } as CSSProperties
  return (
    <div className="sign-page" style={style}>
      <img
        src={LOGO}
        alt={SignWords.LOGO}
        style={{ width: at(SIGN.LOGO_WIDTH), height: at(SIGN.LOGO_HEIGHT) }}
      />
      <h3
        className="sign-page__heading"
        style={{ fontSize: at(SIGN.HEADING_PX) }}
      >
        {SignWords.HEADING.map((line, n) => (
          <span key={line}>
            {n > 0 && ' '}
            {line}
          </span>
        ))}
      </h3>
      <div
        className="sign-page__frame"
        style={{
          padding: at(SIGN.FRAME_PAD),
          borderRadius: at(SIGN.FRAME_RADIUS),
        }}
      >
        <div
          className="sign-page__card"
          style={{
            padding: at(SIGN.CARD_PAD),
            borderRadius: at(SIGN.CARD_RADIUS),
          }}
        >
          <svg
            role="img"
            aria-label={SignWords.CODE}
            viewBox={`${-SIGN.QUIET} ${-SIGN.QUIET} ${span} ${span}`}
            shapeRendering="crispEdges"
            style={{ width: at(SIGN.CODE_PX), height: at(SIGN.CODE_PX) }}
          >
            <path fill={SignColor.PINE} d={qrPath(dark)} />
          </svg>
        </div>
      </div>
      <div className="sign-page__under" style={{ gap: at(SIGN.GAP) }}>
        <p style={{ fontSize: at(SIGN.SCAN_PX) }}>{SignWords.SCAN}</p>
        <p
          className="sign-page__address"
          style={{ fontSize: at(SIGN.ADDRESS_PX) }}
        >
          {SIGN_ADDRESS}
        </p>
      </div>
    </div>
  )
}

/** Loads a picture to draw. */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((done, fail) => {
    const image = new Image()
    image.onload = () => done(image)
    image.onerror = () => fail(new Error('no image'))
    image.src = src
  })
}

/**
 * The last picture saved, kept until the next: iPhone Safari asks before
 * downloading and fetches the picture only once allowed.
 */
let lastPicture: string | null = null

/** Draws the sign as a picture and saves it, as the printed page looks. */
async function saveSign() {
  // The words need the site's own face, loaded, before they're drawn.
  await Promise.all(SIGN_FONTS.map((font) => document.fonts?.load(font)))
  const logo = await loadImage(LOGO)
  const canvas = document.createElement('canvas')
  canvas.width = SIGN.WIDTH * DOWNLOAD_SCALE
  canvas.height = SIGN.HEIGHT * DOWNLOAD_SCALE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('no canvas')
  drawSign(context, logo, DOWNLOAD_SCALE)
  const picture = await new Promise<Blob>((done, fail) =>
    canvas.toBlob(
      (blob) => (blob ? done(blob) : fail(new Error('no picture'))),
      'image/png',
    ),
  )
  if (lastPicture !== null) URL.revokeObjectURL(lastPicture)
  lastPicture = URL.createObjectURL(picture)
  const link = document.createElement('a')
  link.href = lastPicture
  link.download = W.FILE
  link.click()
}
