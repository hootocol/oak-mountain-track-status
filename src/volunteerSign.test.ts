import jsQR from 'jsqr'
import { describe, expect, it } from 'vitest'
import {
  SIGN,
  SIGN_ADDRESS,
  SIGN_URL,
  SignColor,
  SignWords,
  drawSign,
  qrCode,
  qrPath,
  signTops,
  type SignCanvas,
} from './volunteerSign'

/** The code drawn as a picture a phone camera would see: light all round. */
function picture(dark: readonly (readonly boolean[])[], scale = 4) {
  const quiet = 4
  const width = (dark.length + quiet * 2) * scale
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255)
  dark.forEach((row, r) =>
    row.forEach((on, c) => {
      if (!on) return
      for (let y = 0; y < scale; y++) {
        for (let x = 0; x < scale; x++) {
          const at = ((r + quiet) * scale + y) * width + (c + quiet) * scale + x
          pixels.fill(0, at * 4, at * 4 + 3)
        }
      }
    }),
  )
  return { pixels, width }
}

describe('the volunteer sign (user, 2026-12-31)', () => {
  it('points at the volunteer page, and says where in words too', () => {
    expect(SIGN_URL).toBe('https://bmxtrackstatus.com/volunteer')
    expect(SIGN_ADDRESS).toBe('bmxtrackstatus.com/volunteer')
  })

  it('draws a code a phone reads as the volunteer page', () => {
    const { dark } = qrCode(SIGN_URL)
    const { pixels, width } = picture(dark)
    expect(jsQR(pixels, width, width)?.data).toBe(SIGN_URL)
  })

  it('draws the dark squares as one path, one square each', () => {
    const { size, dark } = qrCode(SIGN_URL)
    expect(dark).toHaveLength(size)
    const squares = dark.flat().filter(Boolean).length
    const path = qrPath(dark)
    expect(path.match(/M/g)).toHaveLength(squares)
    // The top left corner of a code is always a dark finder square.
    expect(path.startsWith('M0 0h1v1h-1z')).toBe(true)
  })

  it('puts the logo, heading, code and lines down the page in order, inside its margins', () => {
    const tops = signTops()
    expect(tops.logo).toBe(SIGN.PAD_TOP)
    // The mockup's own spacing: room between the parts, none spare.
    expect(tops.gap).toBeGreaterThan(10)
    expect(tops.heading).toBeGreaterThan(tops.logo + SIGN.LOGO_HEIGHT)
    expect(tops.code).toBeGreaterThan(tops.heading + 2 * SIGN.HEADING_PX)
    expect(tops.under).toBeGreaterThan(tops.code + tops.frame)
    const bottom =
      tops.under + (SIGN.SCAN_PX + SIGN.ADDRESS_PX) * SIGN.LINE + SIGN.GAP
    expect(bottom).toBeCloseTo(SIGN.HEIGHT - SIGN.PAD_BOTTOM)
  })

  it("draws the code's squares on whole pixels, so no light seams show between them", () => {
    // At the download's size a square is 40 pixels and a third.
    const painted = paint(3)
    drawSign(painted.canvas, {} as CanvasImageSource, 3)
    expect(painted.offGrid).toEqual([])
  })

  it('downloads a picture whose code a phone reads, with every line of the sign', () => {
    const painted = paint(2)
    const { canvas, pixels, width, height, texts } = painted
    drawSign(canvas, {} as CanvasImageSource, 2)
    expect(jsQR(pixels, width, height)?.data).toBe(SIGN_URL)
    expect(texts).toEqual([...SignWords.HEADING, SignWords.SCAN, SIGN_ADDRESS])
    expect(painted.images).toBe(1)
    // A light border round the code, as wide as two of its squares, all
    // the way round: what a camera finds its edge by.
    const { size } = qrCode(SIGN_URL)
    const tops = signTops()
    const square = SIGN.CODE_PX / (size + 2 * SIGN.QUIET)
    const inside = SIGN.FRAME_PAD + SIGN.CARD_PAD
    const left = (SIGN.WIDTH - tops.frame) / 2 + inside
    const top = tops.code + inside
    const white = (x: number, y: number) => {
      const at = (Math.round(y * 2) * width + Math.round(x * 2)) * 4
      return (
        pixels[at] === 255 && pixels[at + 1] === 255 && pixels[at + 2] === 255
      )
    }
    const band = SIGN.QUIET * square
    for (let along = 0; along <= SIGN.CODE_PX; along += square / 2) {
      for (const across of [band * 0.25, band * 0.75]) {
        expect(white(left + across, top + along)).toBe(true)
        expect(white(left + SIGN.CODE_PX - across, top + along)).toBe(true)
        expect(white(left + along, top + across)).toBe(true)
        expect(white(left + along, top + SIGN.CODE_PX - across)).toBe(true)
      }
    }
    // The page is pine to its corners.
    expect(SignColor.PINE).toBe('#0f2e24')
    expect([...pixels.slice(0, 3)]).toEqual([15, 46, 36])
    expect([...pixels.slice(-4, -1)]).toEqual([15, 46, 36])
  })
})

/**
 * A canvas that paints rectangles into pixels, enough to read the drawn
 * code back: rounded corners are drawn square, and words are only noted.
 */
function paint(scale: number) {
  const width = SIGN.WIDTH * scale
  const height = SIGN.HEIGHT * scale
  const pixels = new Uint8ClampedArray(width * height * 4)
  const texts: string[] = []
  /** Rectangles whose edges fall between the picture's pixels. */
  const offGrid: number[][] = []
  let images = 0
  let k = 1
  let box: [number, number, number, number] | null = null
  const rgb = (hex: string) =>
    [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
  const rect = (x: number, y: number, w: number, h: number) => {
    const [r, g, b] = rgb(String(canvas.fillStyle))
    const x0 = Math.max(0, Math.round(x * k))
    const y0 = Math.max(0, Math.round(y * k))
    const x1 = Math.min(width, Math.round((x + w) * k))
    const y1 = Math.min(height, Math.round((y + h) * k))
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        const at = (py * width + px) * 4
        pixels[at] = r
        pixels[at + 1] = g
        pixels[at + 2] = b
        pixels[at + 3] = 255
      }
    }
  }
  const canvas: SignCanvas = {
    fillStyle: '#000000',
    font: '',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    setTransform: ((a: number) => {
      k = a
    }) as SignCanvas['setTransform'],
    fillRect: (x: number, y: number, w: number, h: number) => {
      const edges = [x, y, x + w, y + h].map((at) => at * k)
      if (edges.some((at) => Math.abs(at - Math.round(at)) > 1e-6))
        offGrid.push(edges)
      rect(x, y, w, h)
    },
    fillText: (text: string) => {
      texts.push(text)
    },
    drawImage: (() => {
      images++
    }) as SignCanvas['drawImage'],
    beginPath: () => {
      box = null
    },
    roundRect: ((x: number, y: number, w: number, h: number) => {
      box = [x, y, w, h]
    }) as SignCanvas['roundRect'],
    fill: (() => {
      if (box) rect(...box)
    }) as SignCanvas['fill'],
  }
  return {
    canvas,
    pixels,
    width,
    height,
    texts,
    offGrid,
    get images() {
      return images
    },
  }
}
