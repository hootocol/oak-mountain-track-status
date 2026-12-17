import { API } from './adminApp'

/**
 * Moto sheets (user, 2026-12-16): Moto asks for a photo of the moto sheet a
 * question needs, reads it, says what it sees, and asks for the next one
 * until it can explain how the class was made up.
 */

/** A photo of a moto sheet, sent when Moto asked for one. */
export const SHEET_PATH = `${API}/ask/sheet`

/** Sheets a conversation may carry: past this, Haiku's price rises fivefold. */
export const MAX_SHEETS = 8
/** A sheet as Moto is given it, in characters: a full sheet is under half this. */
export const MAX_SHEET_TEXT = 6000
/** A photo, as base64: the page sends one 2000 pixels on its long edge. */
export const MAX_PHOTO = 3_000_000

/** The sheet Moto asked for: a class's name, or null for the rider's own. */
export interface SheetWanted {
  name: string | null
}

export const SheetProblem = {
  PHOTO: 'Send a photo of the moto sheet.',
  NOT_ASKED: 'Moto asks for the sheets it needs. Ask your question first.',
  TOO_MANY: "That's all the sheets Moto can look at in one conversation.",
  UNREAD: "Couldn't read that photo. Try again with the whole class in it.",
} as const

/** How long reading a photo usually takes, as the page says: 20 seconds in the test, and room. Past it, the page says it is still reading. */
export const READING_SECONDS = 30
/** How long a second, careful reading takes, about. */
export const CHECKING_SECONDS = 20

/** Reading a sheet the first time, or again with care. */
export const SheetStage = {
  READING: 'reading',
  CHECKING: 'checking',
} as const
export type SheetStage = (typeof SheetStage)[keyof typeof SheetStage]

/** What the rider is shown sending, as their side of the conversation. */
export const sentSheet = (name: string | null) =>
  name ? `Here's the ${name} sheet.` : "Here's the moto sheet."

/** A rider's row on a sheet, as read from the photo; null where unreadable. */
export interface SheetRider {
  plate?: string | null
  /** Their district ("AL01"), or GC and the like. */
  type?: string | null
  name?: string | null
  serial?: string | null
  /** Their own age and skill letter, printed after the serial ("13I"). */
  age_prof?: string | null
  hometown?: string | null
  sponsor?: string | null
  lane_1st?: string | null
  lane_2nd?: string | null
  lane_3rd?: string | null
  main?: string | null
}

/** One class's block on a sheet, as read. */
export interface SheetClass {
  track?: string | null
  class?: string | null
  date?: string | null
  time?: string | null
  groups?: string | null
  qualifiers?: string | null
  riders_count?: string | null
  moto?: string | null
  main_gates?: string | null
  riders?: SheetRider[] | null
}

const SKILL: Record<string, string> = {
  N: 'Novice',
  I: 'Intermediate',
  E: 'Expert',
  C: 'Cruiser',
}

/** Age ranges from 17 up, by the rulebook's class list (2026, II.2). */
const TWENTY_INCH_RANGES: [number, number][] = [
  [17, 20],
  [21, 25],
  [26, 35],
  [36, 40],
  [41, 45],
  [46, 50],
  [51, 55],
]
const CRUISER_RANGES: [number, number][] = [
  [17, 20],
  [21, 30],
  [31, 35],
  [36, 40],
  [41, 45],
  [46, 50],
  [51, 55],
  [56, 60],
  [61, 65],
]

/**
 * A rider's own age group, from the age and letter the sheet prints ("47E"
 * is 46-50 Expert: user, 2026-12-16); null for a letter it doesn't know.
 */
export function ownGroup(ageProf: string | null | undefined): string | null {
  const found = /^(\d{1,2})\s*([A-Z])$/.exec(ageProf?.trim() ?? '')
  if (!found) return null
  const age = Number(found[1])
  const skill = SKILL[found[2]]
  if (!skill) return null
  const cruiser = found[2] === 'C'
  const youngest = cruiser ? 7 : 5
  const oldest = cruiser ? 66 : 56
  if (age <= youngest) return `${youngest} & Under ${skill}`
  if (age <= 16) return `${age} ${skill}`
  if (age >= oldest) return `${oldest} & Over ${skill}`
  const range = (cruiser ? CRUISER_RANGES : TWENTY_INCH_RANGES).find(
    ([low, high]) => age >= low && age <= high,
  )
  return range ? `${range[0]}-${range[1]} ${skill}` : null
}

/** "HOLDEN MURPHY" as Holden Murphy; a hometown's state stays in capitals. */
function plain(text: string | null | undefined): string | null {
  const trimmed = text?.trim()
  if (!trimmed) return null
  return trimmed
    .replace(/^USA\s*-\s*/i, '')
    .toLowerCase()
    .replace(/(^|[\s'-])\p{L}/gu, (letter) => letter.toUpperCase())
    .replace(/, (\p{L}{2})$/u, (_, state: string) => `, ${state.toUpperCase()}`)
}

/** The state of a district code (AL01), or of a hometown ("PARRISH, FL"). */
const districtState = (type: string | null | undefined) =>
  /^([A-Z]{2})\d{2}$/.exec(type?.trim() ?? '')?.[1] ?? null
const hometownState = (hometown: string | null | undefined) =>
  /,\s*([A-Z]{2})\s*$/i.exec(hometown?.trim() ?? '')?.[1]?.toUpperCase() ?? null

/**
 * Rows whose district isn't in the rider's hometown's state: where a photo
 * at an angle pairs a serial line with the wrong rider (2026-12-16).
 */
export function sheetDoubts(sheet: SheetClass): string[] {
  return (sheet.riders ?? []).flatMap((rider) => {
    const district = districtState(rider.type)
    const home = hometownState(rider.hometown)
    if (district === null || home === null || district === home) return []
    return [
      `${plain(rider.name) ?? 'A rider'}'s district, ${rider.type?.trim()}, isn't in ${plain(rider.hometown)}.`,
    ]
  })
}

/** The classes read from a photo, out of what Claude wrote; none if unreadable. */
export function parseSheetReading(text: string): SheetClass[] {
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start < 0 || end < start) return []
  try {
    const value: unknown = JSON.parse(text.slice(start, end + 1))
    if (!Array.isArray(value)) return []
    return value.filter(isRecord).map(({ riders, ...header }) => ({
      ...asText(header),
      ...(riders !== undefined && {
        riders: Array.isArray(riders)
          ? riders.filter(isRecord).map(asText)
          : null,
      }),
    }))
  } catch {
    return []
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

/**
 * Every value as text or null: a model may give a number for a plate or a
 * lane however it's asked, and what reads the sheet trims text.
 */
function asText(
  record: Record<string, unknown>,
): Record<string, string | null> {
  return Object.fromEntries(
    Object.entries(record).map(([key, value]) => [
      key,
      typeof value === 'string'
        ? value
        : typeof value === 'number'
          ? String(value)
          : null,
    ]),
  )
}

const UNREAD = '?'
const RACE = /^Race at track (\S+) on ([^:]+):/m

/**
 * Which race a sheet, as Moto is given it, is from; none when its track or
 * date wasn't read, so a sheet is never called another race for that.
 */
export function raceOfSheet(text: string): string | null {
  const [, track, date] = RACE.exec(text) ?? []
  if (!track || !date || track === UNREAD || date.trim() === UNREAD) return null
  // 7/14/2024 and 07/14/2024 are one day.
  return `track ${track} on ${date.trim().replace(/\b0+(\d)/g, '$1')}`
}

const shown = (value: string | null | undefined) => value?.trim() || UNREAD

/** One rider's line: who, where from, their own group and their lanes. */
function riderLine(rider: SheetRider): string {
  const where = [rider.type?.trim(), plain(rider.hometown)]
    .filter(Boolean)
    .join(', ')
  const group = ownGroup(rider.age_prof)
  const ageProf = rider.age_prof?.trim()
  const lanes = [rider.lane_1st, rider.lane_2nd, rider.lane_3rd]
    .map((lane) => lane?.trim())
    .filter(Boolean)
    .join(', ')
  return [
    `- #${shown(rider.plate)} ${plain(rider.name) ?? 'name not read'}`,
    where ? ` (${where})` : '',
    ': ',
    ageProf
      ? `${ageProf}${group ? `, own group ${group}` : ''}`
      : 'age and skill not read',
    lanes ? `; lanes ${lanes}` : '',
    rider.main?.trim() ? `; main ${rider.main.trim()}` : '',
  ].join('')
}

/** A class named as an age group is: "15 Expert", "46-50 Expert", "7 & Under Cruiser". */
const AGE_GROUP =
  /^(\d{1,2}(-\d{1,2})?|\d{1,2} & (Under|Over)) (Novice|Intermediate|Expert|Cruiser)$/i

const sameGroup = (a: string, b: string) =>
  a.replace(/\s+/g, ' ').toLowerCase() === b.replace(/\s+/g, ' ').toLowerCase()

/**
 * Who in a class isn't in their own age group, worked out from the rows
 * rather than left to Moto to spot (user, 2026-12-17). Nothing when the
 * class's name isn't an age group, rather than call everyone moved.
 */
function movedLine(sheet: SheetClass): string | null {
  const name = sheet.class?.trim().replace(/\s+/g, ' ')
  if (!name || !AGE_GROUP.test(name)) return null
  const riders = (sheet.riders ?? []).map((rider) => ({
    who: plain(rider.name) ?? `#${shown(rider.plate)}`,
    group: ownGroup(rider.age_prof),
  }))
  const read = riders.filter((rider) => rider.group !== null)
  if (read.length === 0) return null
  const moved = read.filter((rider) => !sameGroup(rider.group!, name))
  const unread = riders.filter((rider) => rider.group === null)
  return [
    moved.length > 0
      ? `Not in their own group: ${moved.map((rider) => `${rider.who} (own group ${rider.group})`).join(', ')}.`
      : `Every rider read is in their own group, ${name}.`,
    ...(unread.length > 0
      ? [`Not read: ${unread.map((rider) => rider.who).join(', ')}.`]
      : []),
  ].join(' ')
}

/** A sheet's classes as Moto is given them: plain lines, each rider's own group worked out. */
export function describeSheet(classes: SheetClass[]): string {
  return classes
    .map((sheet) => {
      const groups = shown(sheet.groups)
      const head = [
        `Race at track ${shown(sheet.track)} on ${shown(sheet.date)}: class ${shown(sheet.class)}`,
        `moto ${shown(sheet.moto)}`,
        `${groups} group${groups === '1' ? '' : 's'}`,
        `${shown(sheet.riders_count)} riders`,
        `qualifiers ${shown(sheet.qualifiers)}`,
        ...(sheet.main_gates?.trim()
          ? [`main gates ${sheet.main_gates.trim()}`]
          : []),
      ].join(', ')
      const moved = movedLine(sheet)
      return [
        head,
        ...(moved ? [moved] : []),
        ...(sheet.riders ?? []).map(riderLine),
      ].join('\n')
    })
    .join('\n\n')
}
