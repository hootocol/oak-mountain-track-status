import type Anthropic from '@anthropic-ai/sdk'
import { parseSheetReading, type SheetReading } from '../shared/motoSheets'
import type { Claude, Lookup } from './ask'

/**
 * Reading photos of moto sheets (user, 2026-12-16). Haiku read straight
 * photos right in a test of four real sheets; at an angle it paired serial
 * lines with the wrong riders, which Sonnet read right, at about fifteen
 * times the price. So Haiku reads first, and Sonnet only a doubtful photo.
 */
export const READ_MODEL = 'claude-haiku-5-5'
export const CAREFUL_MODEL = 'claude-sonnet-5-5'

/** A reading took up to 20 seconds in the test: room to spare. */
export const READ_TIMEOUT_MS = 45_000

/** Room for a photo of three classes, every row written out. */
const MAX_TOKENS = 16_000

/** Reads a photo (base64 JPEG): which way it faces and the classes on it, with care when asked. */
export type SheetReader = (
  photo: string,
  careful: boolean,
) => Promise<SheetReading>

const READ_PROMPT = `This is a phone photo of USA BMX moto sheets posted at a track. Read every class block whose header or riders are visible, even partly.

Give only a JSON object: { "turn": number, "classes": [...] }.

turn is how many degrees clockwise the photo must be turned for the sheet's printed text to read upright, left to right: 0, 90, 180 or 270.

classes has one object per class block, top to bottom, with:
track, class, date, time, groups, qualifiers, riders_count, moto, main_gates,
riders: [{ plate, type, name, serial, age_prof, hometown, sponsor, lane_1st, lane_2nd, lane_3rd, main }],
corners: [[x, y], [x, y], [x, y], [x, y]]

Every value is a string or null. age_prof is the age and proficiency letter printed after the serial number (for example "13I", or "12G" for a Girls Expert). Each rider's serial line is printed just above or beside their name: pair each with its own rider, counting rows from the top of the block. Give a block's header fields as null when its top is cut off.
Use null for anything you cannot read clearly. Never guess a letter or digit.
corners are the four corners of the block as it appears in this photo, in pixels of this image, in this order: top left, top right, bottom right, bottom left. The block runs from its header line to the bottom of its rider rows, and from the left of its plate column to the right of its Main column. The photo may be taken at an angle, so follow the block's edges, not a straight box. A block cut off by the photo's edge ends at that edge. Unlike the other values, corners are numbers.`

export function claudeReader(claude: Claude): SheetReader {
  return async (photo, careful) => {
    const reply = await claude.messages.create({
      model: careful ? CAREFUL_MODEL : READ_MODEL,
      max_tokens: MAX_TOKENS,
      output_config: { effort: 'low' },
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'image',
              source: { type: 'base64', media_type: 'image/jpeg', data: photo },
            },
            { type: 'text', text: READ_PROMPT },
          ],
        },
      ],
    })
    if (reply.stop_reason === 'max_tokens') throw new Error('Reading cut off.')
    return parseSheetReading(
      reply.content
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join(''),
    )
  }
}

/**
 * A JPEG's width and height, from its frame header, or null: the outlines
 * of the motos are drawn as parts of the photo (user, 2026-12-20). A
 * canvas's JPEG has it within the first few hundred bytes.
 */
export function photoSize(
  photo: string,
): { width: number; height: number } | null {
  let bytes: string
  try {
    bytes = atob(photo.slice(0, HEADER_CHARS))
  } catch {
    return null
  }
  const at = (i: number) => bytes.charCodeAt(i)
  const word = (i: number) => (at(i) << 8) | at(i + 1)
  if (at(0) !== 0xff || at(1) !== 0xd8) return null
  for (let i = 2; i + 9 <= bytes.length; i += 2 + word(i + 2)) {
    if (at(i) !== 0xff) return null
    const marker = at(i + 1)
    // A start-of-frame marker: C0 to CF, but not C4, C8 or CC.
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      ![0xc4, 0xc8, 0xcc].includes(marker)
    ) {
      const height = word(i + 5)
      const width = word(i + 7)
      return width > 0 && height > 0 ? { width, height } : null
    }
  }
  return null
}

/**
 * The size Claude reads a photo at, and gives corners in: the photo's own,
 * or shrunk to fit its limits when too big (the vision-coordinates guide:
 * Haiku 5.5 and Sonnet 5.5 read up to 2576 pixels a side and 4784 visual
 * tokens, a token for each 28 by 28 pixels). A phone photo of 2000 by 1500
 * fits; a square one of 2000 is read at 1932 (review, 2026-12-20).
 */
export function readSize(
  size: { width: number; height: number } | null,
): { width: number; height: number } | null {
  if (!size) return null
  const tiles = (n: number) => Math.ceil(n / VISION_TILE)
  const fits = (width: number, height: number) =>
    tiles(width) * VISION_TILE <= VISION_EDGE &&
    tiles(height) * VISION_TILE <= VISION_EDGE &&
    tiles(width) * tiles(height) <= VISION_TOKENS
  const { width, height } = size
  if (fits(width, height)) return size
  const long = Math.max(width, height)
  const short = Math.min(width, height)
  // Divided by the aspect, as the API does: its float decides an exact half.
  const aspect = long / short
  const shortOf = (n: number) => Math.max(roundHalfEven(n / aspect), 1)
  // The longest long side that fits, found by halves, as the API does.
  let fitting = 1
  let over = long
  while (fitting + 1 < over) {
    const middle = Math.floor((fitting + over) / 2)
    if (fits(middle, shortOf(middle))) fitting = middle
    else over = middle
  }
  return width >= height
    ? { width: fitting, height: shortOf(fitting) }
    : { width: shortOf(fitting), height: fitting }
}

const VISION_TILE = 28
const VISION_EDGE = 2576
const VISION_TOKENS = 4784

/** Rounding as the API does it: an exact half goes to the even neighbor. */
function roundHalfEven(n: number): number {
  const floor = Math.floor(n)
  const part = n - floor
  if (part !== 0.5) return Math.round(n)
  return floor % 2 === 0 ? floor : floor + 1
}

/** Enough of the photo's base64 for its header, segments before the frame included. */
const HEADER_CHARS = 65_536

/** The longest class name taken from Moto: "56 & Over Women Cruiser" and then some. */
const LONGEST_NAME = 40

/** The class Moto asked for, from what it called the tool with; null for the rider's own. */
export function sheetName(input: unknown): string | null {
  if (typeof input !== 'object' || input === null) return null
  const { class: name } = input as Record<string, unknown>
  if (typeof name !== 'string' || name.trim() === '') return null
  return name.trim().slice(0, LONGEST_NAME)
}

/** Moto asking for a photo of a moto sheet; the page then offers a photo button. */
export const SHEET_REQUEST: Omit<Lookup, 'run'> = {
  tool: {
    name: 'ask_for_moto_sheet',
    description:
      "Shows the asker a button to send a photo of a moto sheet. Use it for any question about a particular moto or class, or why a rider is in one, when you don't have the sheet: the asker's rider's own sheet first (leave class out), then any other class's sheet from the same race that explaining needs (give its name, such as \"14 Intermediate\"). Ask for one sheet at a time.",
    input_schema: {
      type: 'object',
      properties: {
        class: {
          type: 'string',
          description:
            'The class whose sheet you need, as the sheets name classes ("9 Novice", "46-50 Expert"). Leave out for the rider\'s own sheet.',
        },
      },
    },
  } satisfies Anthropic.Tool,
  tag: 'sheet_request',
  failed: "The button couldn't be shown: ask in words instead.",
}

/**
 * Moto asking which points the race was: moto sheets don't print them (user,
 * 2026-12-20), so the page shows a button for each, to tap, not type.
 */
export const RACE_POINTS_REQUEST: Omit<Lookup, 'run'> = {
  tool: {
    name: 'ask_race_points',
    description:
      "Shows the asker four buttons to tap the race's points: single, double, triple or quadruple. Moto sheets don't show them, so never assume single points. Use it when asked what a place is worth or how many points a rider gets, unless the asker has already said the race's points in this conversation.",
    input_schema: { type: 'object', properties: {} },
  } satisfies Anthropic.Tool,
  tag: 'race_points_request',
  failed:
    "The buttons couldn't be shown: ask in words whether it was a single, double, triple or quadruple point race.",
}

/**
 * Moto asking which moto on a sheet is the asker's (user, 2026-12-20: it
 * took the first of three). The buttons are the sheet's own motos, from the
 * Worker's reading, never Moto's words.
 */
export const MOTO_CHOICE_REQUEST: Omit<Lookup, 'run'> = {
  tool: {
    name: 'ask_which_moto',
    description:
      "Shows the asker a button for each moto on the latest moto sheet. Use it when that sheet shows more than one moto and the conversation doesn't make clear which is the asker's: never pick one yourself.",
    input_schema: { type: 'object', properties: {} },
  } satisfies Anthropic.Tool,
  tag: 'moto_choice',
  failed: "The buttons couldn't be shown: ask in words which moto is theirs.",
}

/** What Moto is told once the buttons for each moto are up. */
export const MOTO_CHOICE_ASKED =
  'The page now shows a button for each moto on the sheet. The asker sees only what you write from here on: write the whole answer now. Say nothing about any one moto yet: say, in a sentence, which race the sheet is from and that it shows more than one moto, and to tap theirs.'

/** What Moto is told when the sheet shows a single moto: nothing to pick. */
export const ONE_MOTO =
  'The sheet shows only one moto, so no buttons were shown: go on with it.'

/** What Moto is told once the race points buttons are up. */
export const RACE_POINTS_ASKED =
  "The page now shows a button for each race's points. The asker sees only what you write from here on: write the whole answer now. Give no points yet; say, in a sentence, that a moto sheet doesn't show whether the race was single, double, triple or quadruple points, and to tap which it was."

/** What Moto is told once the button is up. */
export const SHEET_ASKED =
  'The page now shows a button to send that sheet. The asker sees only what you write from here on, nothing you wrote before asking for the sheet: write the whole answer now. Answer the question first, as fully as your rules ask (what you see, what you have worked out, the whole path when the asker is confused); then, at the end, say which sheet you need and why, in a sentence, and to take the photo straight on with the whole class in it.'
