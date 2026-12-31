/**
 * The printable volunteer sign's QR code (user, 2026-12-31: "I want to
 * create a QR code... That allows people to scan the QR code and enter
 * their information into a volunteer registration form").
 */

import qrcode from 'qrcode-generator'
import { SITE_DOMAIN } from '../shared/place'
import { SitePath } from '../shared/sitePages'

/** The address the sign shows under the code, for anyone who types it. */
export const SIGN_ADDRESS = `${SITE_DOMAIN}${SitePath.VOLUNTEER}`
/** What the code opens: the volunteer page. */
export const SIGN_URL = `https://${SIGN_ADDRESS}`

/**
 * A QR code for `text`: `size` squares across, `dark[row][column]`. Medium
 * error correction, so a sign a little scuffed or rained on still reads.
 */
export function qrCode(text: string): { size: number; dark: boolean[][] } {
  const code = qrcode(0, 'M')
  code.addData(text)
  code.make()
  const size = code.getModuleCount()
  const dark = Array.from({ length: size }, (_, row) =>
    Array.from({ length: size }, (_, column) => code.isDark(row, column)),
  )
  return { size, dark }
}

/** The dark squares as one SVG path, one unit each. */
export function qrPath(dark: readonly (readonly boolean[])[]): string {
  let path = ''
  dark.forEach((row, r) =>
    row.forEach((on, c) => {
      if (on) path += `M${c} ${r}h1v1h-1z`
    }),
  )
  return path
}

/** The sign's colors: the site's pine and number-plate yellow. */
export const SignColor = {
  PINE: '#0f2e24',
  PLATE: '#ffd23f',
  WHITE: '#ffffff',
} as const

/**
 * The sign's layout, as agreed in the mockup (user, 2026-12-31: "the QR
 * code needs to be large and the text needs to be large... No small
 * text"), in CSS pixels on a letter page: 8.5 by 11 inches at 96 an inch.
 */
export const SIGN = {
  WIDTH: 816,
  HEIGHT: 1056,
  PAD_TOP: 40,
  PAD_BOTTOM: 44,
  LOGO_WIDTH: 230,
  /** public/logo.svg's own shape, 1474 by 942. */
  LOGO_HEIGHT: (230 * 942) / 1474,
  HEADING_PX: 76,
  FRAME_PAD: 18,
  FRAME_RADIUS: 28,
  CARD_PAD: 22,
  CARD_RADIUS: 16,
  CODE_PX: 440,
  /** Light squares round the code, so a camera finds its edge. */
  QUIET: 2,
  SCAN_PX: 54,
  ADDRESS_PX: 44,
  /** Line height of the two lines under the code. */
  LINE: 1.05,
  GAP: 6,
} as const

/** The sign's words, the same printed and downloaded. */
export const SignWords = {
  HEADING: ['Volunteer at', 'Oak Mountain BMX'],
  SCAN: 'Scan with your phone camera',
  LOGO: 'Oak Mountain BMX',
  CODE: `QR code for ${SIGN_ADDRESS}`,
} as const

const FRAME = SIGN.CODE_PX + 2 * (SIGN.CARD_PAD + SIGN.FRAME_PAD)
const HEADING = SIGN.HEADING_PX * SignWords.HEADING.length
const UNDER = (SIGN.SCAN_PX + SIGN.ADDRESS_PX) * SIGN.LINE + SIGN.GAP

/**
 * Where each part's top sits: logo, heading, code, the lines under it,
 * spread evenly down the page between its margins.
 */
export function signTops() {
  const free =
    SIGN.HEIGHT -
    SIGN.PAD_TOP -
    SIGN.PAD_BOTTOM -
    (SIGN.LOGO_HEIGHT + HEADING + FRAME + UNDER)
  const gap = free / 3
  const logo = SIGN.PAD_TOP
  const heading = logo + SIGN.LOGO_HEIGHT + gap
  const code = heading + HEADING + gap
  const under = code + FRAME + gap
  return { logo, heading, code, under, gap, frame: FRAME }
}

/** What drawing the sign needs of a canvas: a part of the 2D context. */
export type SignCanvas = Pick<
  CanvasRenderingContext2D,
  | 'fillStyle'
  | 'font'
  | 'textAlign'
  | 'textBaseline'
  | 'fillRect'
  | 'fillText'
  | 'drawImage'
  | 'beginPath'
  | 'roundRect'
  | 'fill'
  | 'setTransform'
>

/** The display face, as the site loads it (src/main.tsx). */
const face = (weight: number, px: number, italic = false) =>
  `${italic ? 'italic ' : ''}${weight} ${px}px "Barlow Condensed", "Arial Narrow", sans-serif`

/** The fonts the sign's words use, to load before drawing them. */
export const SIGN_FONTS = [
  face(900, SIGN.HEADING_PX, true),
  face(800, SIGN.SCAN_PX),
]

/**
 * Draws the sign at `scale` times its size in CSS pixels: the downloaded
 * picture, the same as the printed page.
 */
export function drawSign(
  canvas: SignCanvas,
  logo: CanvasImageSource,
  scale: number,
) {
  const { dark } = qrCode(SIGN_URL)
  const tops = signTops()
  const middle = SIGN.WIDTH / 2
  canvas.setTransform(scale, 0, 0, scale, 0, 0)
  canvas.fillStyle = SignColor.PINE
  canvas.fillRect(0, 0, SIGN.WIDTH, SIGN.HEIGHT)
  canvas.drawImage(
    logo,
    middle - SIGN.LOGO_WIDTH / 2,
    tops.logo,
    SIGN.LOGO_WIDTH,
    SIGN.LOGO_HEIGHT,
  )

  canvas.textAlign = 'center'
  canvas.textBaseline = 'top'
  canvas.fillStyle = SignColor.WHITE
  canvas.font = face(900, SIGN.HEADING_PX, true)
  SignWords.HEADING.forEach((line, n) =>
    canvas.fillText(line, middle, tops.heading + n * SIGN.HEADING_PX),
  )

  const left = middle - tops.frame / 2
  canvas.fillStyle = SignColor.PLATE
  canvas.beginPath()
  canvas.roundRect(left, tops.code, tops.frame, tops.frame, SIGN.FRAME_RADIUS)
  canvas.fill()
  const card = tops.frame - 2 * SIGN.FRAME_PAD
  canvas.fillStyle = SignColor.WHITE
  canvas.beginPath()
  canvas.roundRect(
    left + SIGN.FRAME_PAD,
    tops.code + SIGN.FRAME_PAD,
    card,
    card,
    SIGN.CARD_RADIUS,
  )
  canvas.fill()
  // The code with its light edge fills the card's middle, as on the page.
  const square = SIGN.CODE_PX / (dark.length + 2 * SIGN.QUIET)
  const codeLeft = left + SIGN.FRAME_PAD + SIGN.CARD_PAD + SIGN.QUIET * square
  const codeTop =
    tops.code + SIGN.FRAME_PAD + SIGN.CARD_PAD + SIGN.QUIET * square
  canvas.fillStyle = SignColor.PINE
  // Each square's edges on whole pixels of the picture, so squares side
  // by side meet exactly, with no light seams between them.
  const snap = (at: number) => Math.round(at * scale) / scale
  const xs = (c: number) => snap(codeLeft + c * square)
  const ys = (r: number) => snap(codeTop + r * square)
  dark.forEach((row, r) =>
    row.forEach((on, c) => {
      if (on)
        canvas.fillRect(xs(c), ys(r), xs(c + 1) - xs(c), ys(r + 1) - ys(r))
    }),
  )

  canvas.fillStyle = SignColor.WHITE
  canvas.font = face(800, SIGN.SCAN_PX)
  canvas.fillText(SignWords.SCAN, middle, tops.under)
  canvas.fillStyle = SignColor.PLATE
  canvas.font = face(800, SIGN.ADDRESS_PX)
  canvas.fillText(
    SIGN_ADDRESS,
    middle,
    tops.under + SIGN.SCAN_PX * SIGN.LINE + SIGN.GAP,
  )
}
