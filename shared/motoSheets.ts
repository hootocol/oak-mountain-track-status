import { API } from './adminApp'

/**
 * Moto sheets (user, 2026-12-16): Moto asks for a photo of the moto sheet a
 * question needs, reads it, says what it sees, and asks for the next one
 * until it can explain how the class was made up.
 */

/** A photo of a moto sheet, sent when Moto asked for one. */
export const SHEET_PATH = `${API}/ask/sheet`

/**
 * Sheets a conversation may carry: four whole pages keep a question under
 * the 100,000 tokens past which Haiku's price rises fivefold; five went past
 * it (counted 2026-12-21; user: "4 sheets").
 */
export const MAX_SHEETS = 4
/**
 * A sheet as Moto is given it, in characters: a photo of a whole posted page,
 * four classes of eight riders with each place's points at all four race
 * points, is about 12,600 (2026-12-20; 6000 cut the last class off), and
 * 13,800 at its longest once each class says how it's raced (2026-12-21).
 * Counted on 2026-12-21, Moto's question is about 73,000 tokens without
 * sheets, and each sheet at this length adds about 6,000 (MAX_SHEETS).
 */
export const MAX_SHEET_TEXT = 14_000
/** The most motos offered to pick from, and the longest name taken for one. */
export const MAX_MOTO_CHOICES = 8
export const MAX_MOTO_WORDS = 60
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
  /** Its four corners on the photo, in pixels: top left, top right, bottom right, bottom left. */
  corners?: Corner[] | null
}

/** A point on a photo, [x, y]: in pixels as read, or as parts of its width and height. */
export type Corner = [number, number]

/** How far clockwise a photo must turn for its sheet to read upright. */
export const SHEET_TURNS = [0, 90, 180, 270] as const
export type SheetTurn = (typeof SHEET_TURNS)[number]

/** A photo as read: which way it must turn, and its classes. */
export interface SheetReading {
  turn: SheetTurn
  classes: SheetClass[]
}

/**
 * A moto's outline on the photo, to tap it (user, 2026-12-20: "a four-sided
 * polygon around the motos on the sheet, and you would tap one"): named as
 * its button, its corners as parts of the photo's width and height.
 */
export interface MotoOutline {
  moto: string
  corners: Corner[]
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
  const girl = readRider(ageProf)
  if (girl?.letter === GIRLS_EXPERT) return girlsExpertGroup(girl.age)
  const read = readAgeProf(ageProf)
  if (!read) return null
  const group = ageGroup(read.age, read.letter === 'C')
  return group && `${group.name} ${SKILL[read.letter]}`
}

/** The age and skill letter a sheet prints ("13I"); null if unread or unknown. */
function readAgeProf(ageProf: string | null | undefined) {
  const found = /^(\d{1,2})\s*([A-Z])$/.exec(ageProf?.trim() ?? '')
  if (!found || !SKILL[found[2]]) return null
  return { age: Number(found[1]), letter: found[2] }
}

/** A Girls Expert's letter on a sheet ("12G": user, 2026-12-20). */
const GIRLS_EXPERT = 'G'

/** Girls Expert classes from 17 up (2026 rulebook, II): Women Expert. */
const WOMEN_EXPERT_RANGES: [number, number][] = [
  [17, 20],
  [21, 30],
  [31, 40],
  [41, 50],
]

/** A Girls Expert's own class by age, from the rulebook's list. */
function girlsExpertGroup(age: number): string | null {
  if (age <= 5) return '5 & Under Girls Expert'
  if (age <= 14) return `${age} Girls Expert`
  if (age <= 16) return '15-16 Girls Expert'
  if (age >= 51) return '51 & Over Women Expert'
  const range = WOMEN_EXPERT_RANGES.find(
    ([low, high]) => age >= low && age <= high,
  )
  return range ? `${range[0]}-${range[1]} Women Expert` : null
}

/** The age and letter a sheet prints, a Girls Expert's G included. */
function readRider(ageProf: string | null | undefined) {
  const found = /^(\d{1,2})\s*([A-Z])$/.exec(ageProf?.trim() ?? '')
  if (!found || !(SKILL[found[2]] || found[2] === GIRLS_EXPERT)) return null
  return { age: Number(found[1]), letter: found[2] }
}

/**
 * An age's group ("13", "5 & Under", "46-50"), with the youngest age in it
 * to put groups in order; null for an age in no group.
 */
function ageGroup(age: number, cruiser: boolean) {
  const youngest = cruiser ? 7 : 5
  const oldest = cruiser ? 66 : 56
  if (age <= youngest) return { name: `${youngest} & Under`, from: 0 }
  if (age <= 16) return { name: `${age}`, from: age }
  if (age >= oldest) return { name: `${oldest} & Over`, from: oldest }
  const range = (cruiser ? CRUISER_RANGES : TWENTY_INCH_RANGES).find(
    ([low, high]) => age >= low && age <= high,
  )
  return range ? { name: `${range[0]}-${range[1]}`, from: range[0] } : null
}

/** Whether a win would count toward moving up. */
export const MoveUp = {
  COUNTS: 'counts',
  DOES_NOT: 'does not',
  CANT_TELL: "can't tell",
} as const
export type MoveUp = (typeof MoveUp)[keyof typeof MoveUp]

/** A Novice's or Intermediate's verdict, were they to win the class. */
export interface MoveUpWin {
  who: string
  ageProf: string
  counts: MoveUp
  /** The riders beaten who are in reach: their age group, their skill or higher. */
  beats: number
  /** Who's in reach, in words: "13 or older at Novice or higher". */
  reach: string
  /** Riders whose age and skill weren't read. */
  unread: number
}

/**
 * Skill in order. A Girls Expert races as an Intermediate (user,
 * 2026-12-20; III.A Step 3); a Novice or Intermediate win needs only the
 * winner's skill or higher, so she's in reach whether printed I or E.
 */
const RANK: Record<string, number> = { N: 1, I: 2, [GIRLS_EXPERT]: 2, E: 3 }
/** Riders in reach a win must beat (2026 rulebook, Proficiency Advancement). */
const MOVE_UP_BEATS = 2
/** The first age the 17 and over rule covers: 17-20, the fastest group. */
const ADULT_AGE = 17

/**
 * Whether each Novice's and Intermediate's win in this class would count
 * toward moving up, by the 2026 rulebook's Proficiency Advancement (user,
 * 2026-12-20), from the roster alone: the winner beats everyone else.
 * 16 and under, they must beat two riders their age group or older at
 * their skill or higher; 17 and over, their age group or younger down to
 * 17-20, never a rider 16 or under (the track's reading). Open and
 * cruiser wins never count. Worked out here, not left to Moto.
 */
export function moveUpWins(sheet: SheetClass): MoveUpWin[] {
  const never = /\b(open|cruiser)\b/i.test(sheet.class ?? '')
  const riders = (sheet.riders ?? []).map((rider) => {
    const read = readRider(rider.age_prof)
    return {
      who: riderName(rider),
      ageProf: rider.age_prof?.trim() ?? '',
      read,
      group: read && ageGroup(read.age, read.letter === 'C'),
    }
  })
  const total = ridersIn(sheet)
  const partial = Number.isFinite(total) && total > riders.length
  return riders.flatMap((rider, index) => {
    const { read, group } = rider
    if (!read || !group || !(read.letter === 'N' || read.letter === 'I'))
      return []
    const adult = read.age >= ADULT_AGE
    const others = riders.filter((_, other) => other !== index)
    const inReach = others.filter(
      (other) =>
        other.read &&
        other.group &&
        (RANK[other.read.letter] ?? 0) >= RANK[read.letter] &&
        (adult
          ? // Their group or younger, down to 17-20 and no further: a
            // pulled-up 16-year-old is an easy win (user, 2026-12-20; the
            // rulebook doesn't say).
            other.read.age >= ADULT_AGE && other.group.from <= group.from
          : other.group.from >= group.from),
    )
    const beats = inReach.length
    const unread = others.filter((other) => !other.group).length
    const counts = never
      ? MoveUp.DOES_NOT
      : partial
        ? MoveUp.CANT_TELL
        : beats >= MOVE_UP_BEATS
          ? MoveUp.COUNTS
          : beats + unread >= MOVE_UP_BEATS
            ? MoveUp.CANT_TELL
            : MoveUp.DOES_NOT
    return [
      {
        who: rider.who,
        ageProf: rider.ageProf,
        counts,
        beats,
        reach: `${adult ? (group.from === ADULT_AGE ? group.name : `${group.name} down to 17-20`) : `${group.name} or older`} at ${SKILL[read.letter]} or higher`,
        unread,
      },
    ]
  })
}

/** The district points table's columns (2026 rulebook, VII). */
export const PointsColumn = {
  NOVICE: 'Novice',
  INTERMEDIATE: 'Intermediate',
  EXPERT: 'Expert',
  GIRLS_EXPERT: 'Girls Expert',
  CRUISER: 'Cruiser',
} as const
export type PointsColumn = (typeof PointsColumn)[keyof typeof PointsColumn]

/** District points for 1st to 8th in a main, by column (VII). */
const DISTRICT_POINTS: Record<PointsColumn, readonly number[]> = {
  [PointsColumn.NOVICE]: [25, 20, 15, 12, 10, 7, 5, 3],
  [PointsColumn.INTERMEDIATE]: [50, 40, 30, 25, 20, 15, 10, 5],
  [PointsColumn.EXPERT]: [100, 80, 60, 50, 40, 30, 20, 10],
  [PointsColumn.GIRLS_EXPERT]: [100, 80, 60, 50, 40, 30, 20, 10],
  [PointsColumn.CRUISER]: [100, 80, 60, 50, 40, 30, 20, 10],
}
const BY_RANK: Record<number, PointsColumn> = {
  1: PointsColumn.NOVICE,
  2: PointsColumn.INTERMEDIATE,
  3: PointsColumn.EXPERT,
}
const OPEN = /\bopen\b/i
const CRUISER_CLASS = /\bcruiser\b/i
const GIRLS_EXPERT_CLASS = /\b(girls?|women'?s?)\s+expert\b/i

/** What each place is worth to one rider on the sheet. */
export interface PlacePoints {
  who: string
  ageProf: string
  /** Their points column; null when a rider not read or not shown could raise it. */
  column: PointsColumn | null
  /** 1st to 8th; empty when the column isn't known. */
  places: readonly number[]
  /** One for each rider in the class, from the count the sheet prints; null without one. */
  riderPoints: number | null
}

/**
 * What each place in this class is worth to every rider on the sheet, in
 * district points at a single-point race (2026 rulebook, VII; user,
 * 2026-12-20). Everyone gets the column of the highest skill on the gate
 * (rule 8), a Girls Expert counting as an Intermediate for the others; a
 * Girls Expert gets Girls Expert points (rule 9), and so does every rider
 * in a Girls Expert class ("whichever class they end up in"). Cruisers get
 * cruiser points; an open class earns none (rule 7). Every rider also gets
 * a point for each rider in the class. Worked out here, not left to Moto.
 */
export function placePoints(sheet: SheetClass): PlacePoints[] {
  const name = sheet.class ?? ''
  if (OPEN.test(name)) return []
  const riders = (sheet.riders ?? []).map((rider) => ({
    who: riderName(rider),
    ageProf: rider.age_prof?.trim() ?? '',
    read: readRider(rider.age_prof),
  }))
  const total = ridersIn(sheet)
  const riderPoints = Number.isFinite(total) ? total : null
  const unseen =
    riders.some((rider) => !rider.read) ||
    (riderPoints !== null && riderPoints > riders.length)
  const top = Math.max(
    0,
    ...riders.map((r) => (r.read && RANK[r.read.letter]) || 0),
  )
  const columnOf = (letter: string | undefined): PointsColumn | null => {
    if (CRUISER_CLASS.test(name) || letter === 'C') return PointsColumn.CRUISER
    if (GIRLS_EXPERT_CLASS.test(name) || letter === GIRLS_EXPERT)
      return PointsColumn.GIRLS_EXPERT
    const rank = Math.max(top, (letter && RANK[letter]) || 0)
    if (rank < RANK.E && unseen) return null
    return BY_RANK[rank] ?? null
  }
  return riders.map((rider) => {
    const column = columnOf(rider.read?.letter)
    return {
      who: rider.who,
      ageProf: rider.ageProf,
      column,
      places: column ? DISTRICT_POINTS[column] : [],
      riderPoints,
    }
  })
}

/** Places as Moto lists them, "- First - 206" (user, 2026-12-20). */
const PLACE_NAMES = [
  'First',
  'Second',
  'Third',
  'Fourth',
  'Fifth',
  'Sixth',
  'Seventh',
  'Eighth',
]

/**
 * A race's points, for the asker to pick (user, 2026-12-20): moto sheets
 * don't print them, so Moto never assumes single points. A multi-point race
 * multiplies every point, rider points too (2026 rulebook, VII, rule 6).
 * `short` is the button's; `words` is what tapping it sends.
 */
export const SHEET_RACE_POINTS = [
  { times: 1, short: 'Single', words: 'Single points', at: 'at single points' },
  {
    times: 2,
    short: 'Double',
    words: 'Double points',
    at: 'at double points',
    many: 'two',
  },
  {
    times: 3,
    short: 'Triple',
    words: 'Triple points',
    at: 'at triple points',
    many: 'three',
  },
  {
    times: 4,
    short: 'Quadruple',
    words: 'Quadruple points',
    at: 'at quadruple points',
    many: 'four',
  },
] as const
const [SINGLE, ...MULTI] = SHEET_RACE_POINTS

/** Moto's line for a class: what each place is worth to each rider. */
function pointsLine(sheet: SheetClass): string | null {
  if (OPEN.test(sheet.class ?? ''))
    return 'An open class earns no points (rulebook VII, rule 7).'
  const all = placePoints(sheet)
  if (all.length === 0) return null
  const named = (list: PlacePoints[]) => {
    const names = list.map(
      (p) => `${p.who}${p.ageProf ? ` (${p.ageProf})` : ''}`,
    )
    return names.length < 2
      ? names.join('')
      : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  }
  // The class's riders: in each place's points, when the sheet prints them
  // (user, 2026-12-20: Moto gave 1st as 200 at a double, not 206).
  const riderPoints = all[0].riderPoints
  // Every place the race has: one for each rider (user, 2026-12-20), and
  // without the class's count, the riders read. The table stops at the 8 of a main.
  const placeCount = riderPoints ?? all.length
  const columns = [...new Set(all.map((p) => p.column))]
  const parts = columns.map((column) => {
    const list = all.filter((p) => p.column === column)
    const earn = list.length === 1 ? 'earns' : 'earn'
    if (!column)
      return `${named(list)}: can't tell, as a rider not read or not on this sheet could be of a higher skill`
    // Worked out here at each race's points: Moto only picks the one asked.
    const runs = SHEET_RACE_POINTS.map(({ times, at }) => {
      const places = DISTRICT_POINTS[column]
        .slice(0, placeCount)
        .map(
          (points, index) =>
            `${PLACE_NAMES[index]} ${(points + (riderPoints ?? 0)) * times}`,
        )
        .join(', ')
      return `${at} ${places}`
    })
    return `${named(list)} ${earn} ${column} points: ${runs.join('; ')}`
  })
  const each =
    riderPoints === null
      ? `Each also earns rider points on top, one for each rider in the class ${SINGLE.at}, ${MULTI.map(
          ({ many, at }) => `${many} ${at}`,
        ).join(', ')}`
      : `Those include rider points, one for each of the ${riderCount(riderPoints)} in the class: ${SHEET_RACE_POINTS.map(
          ({ times, at }) => `${riderPoints * times} ${at}`,
        ).join(', ')}`
  const included =
    riderPoints === null
      ? ''
      : ", each place's points with its rider points already in"
  return `Points by place, in district points (rulebook VII; a multi-point race multiplies every point, rider points too: rule 6), one place for each rider in the class, up to 8${included}. ${parts.join('. ')}. ${each}.`
}

const riderCount = (count: number) =>
  `${count} ${count === 1 ? 'rider' : 'riders'}`

/** Moto's line for a class: whether each one's win would count, and why. */
function moveUpLine(sheet: SheetClass): string | null {
  if (/\b(open|cruiser)\b/i.test(sheet.class ?? ''))
    return 'A win in an open or cruiser class never counts toward moving up (Proficiency Advancement).'
  const wins = moveUpWins(sheet)
  if (wins.length === 0) return null
  const total = ridersIn(sheet)
  const shownCount = sheet.riders?.length ?? 0
  const said = wins.map((win) => {
    const beating = `beating ${riderCount(win.beats)} ${win.reach}`
    if (win.counts === MoveUp.COUNTS)
      return `${win.who} (${win.ageProf}) would count toward moving up, ${beating}`
    if (win.counts === MoveUp.DOES_NOT)
      return `${win.who} (${win.ageProf}) would not, ${beating}`
    return Number.isFinite(total) && total > shownCount
      ? `${win.who} (${win.ageProf}) can't tell: this sheet shows ${shownCount} of the class's ${total} riders`
      : `${win.who} (${win.ageProf}) can't tell, ${beating}, with ${riderCount(win.unread)} not read`
  })
  return `If they won this class (Proficiency Advancement): ${said.join('; ')}.`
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
export function parseSheetReading(text: string): SheetReading {
  const value = jsonIn(text)
  const list = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.classes)
      ? value.classes
      : null
  const turn = isRecord(value) ? turnOf(value.turn) : 0
  if (!list) return { turn: 0, classes: [] }
  return {
    turn,
    classes: list.filter(isRecord).map(({ riders, corners, ...header }) => {
      const found = cornersOf(corners)
      return {
        ...asText(header),
        ...(riders !== undefined && {
          riders: Array.isArray(riders)
            ? riders.filter(isRecord).map(asText)
            : null,
        }),
        ...(found && { corners: found }),
      }
    }),
  }
}

/** The JSON in a reply, an object or an array, out of whatever is around it. */
function jsonIn(text: string): unknown {
  const array = text.indexOf('[')
  const object = text.indexOf('{')
  const isObject = object >= 0 && (array < 0 || object < array)
  const start = isObject ? object : array
  const end = text.lastIndexOf(isObject ? '}' : ']')
  if (start < 0 || end < start) return null
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
}

/** Which way a photo must turn, as read or sent: upright for anything else. */
export const turnOf = (value: unknown): SheetTurn =>
  SHEET_TURNS.find((turn) => turn === value) ?? 0

/** Four corners of two numbers each, or null. */
function cornersOf(value: unknown): Corner[] | null {
  if (!Array.isArray(value) || value.length !== 4) return null
  const corners = value.filter(
    (corner): corner is Corner =>
      Array.isArray(corner) &&
      corner.length === 2 &&
      corner.every((n) => typeof n === 'number' && Number.isFinite(n)),
  )
  return corners.length === 4 ? corners : null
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

/** What the sheet's text says of something not read. */
export const UNREAD = '?'
export const NAME_NOT_READ = 'name not read'
export const SKILL_NOT_READ = 'age and skill not read'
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

/** How many riders the sheet says the class has; NaN when unread. */
const ridersIn = (sheet: SheetClass) =>
  Number.parseInt(sheet.riders_count ?? '', 10)

/**
 * A rider's bike number, the number on their plate. Never their serial,
 * the USA BMX membership number, which Moto once said must match it (user,
 * 2026-12-21).
 */
const bikeNumber = (rider: SheetRider) => `bike ${shown(rider.plate)}`

/** A rider by name, or by bike number when the name couldn't be read. */
const riderName = (rider: SheetRider) => plain(rider.name) ?? bikeNumber(rider)

/** A moto as its button and outline name it: "Moto 20, 17-20 Expert", or the class alone. */
export const motoLabel = (name: string, moto: string | null): string =>
  moto ? `${MOTO_WORD}${moto}${LABEL_JOIN}${name}` : name

const MOTO_WORD = 'Moto '
const LABEL_JOIN = ', '

/** A moto's name on its outline: "Moto 20" of "Moto 20, 17-20 Expert", or the class alone. */
export const shortMotoLabel = (label: string): string =>
  label.startsWith(MOTO_WORD) ? label.split(LABEL_JOIN)[0] : label

/**
 * Each class's first line, as Moto is given a sheet (`describeSheet`): its
 * date, class, moto number and riders, read back by `sheetMotos` and by the
 * points of a moto's riders (shared/motoPoints).
 */
export const CLASS_LINE =
  /^Race at track \S+ on ([^:\n]+): class (.+?), moto (\S+?), \S+ groups?, (\S+) riders/
const CLASS_HEAD = new RegExp(CLASS_LINE.source, 'gm')

/**
 * The motos on a sheet, as Moto is given it, in order: for the asker to tap
 * theirs (user, 2026-12-20: Moto took the first of three). By moto number
 * and class, as the sheet shows them; the class alone when the number wasn't read.
 */
export function sheetMotos(text: string): string[] {
  return [...text.matchAll(CLASS_HEAD)].map(([, , name, moto]) =>
    motoLabel(name, moto === UNREAD ? null : moto),
  )
}

/** Outlines as the site sent them or the browser kept them: each checked, the bad dropped. */
export function motoOutlinesOf(value: unknown): MotoOutline[] {
  if (!Array.isArray(value)) return []
  return value
    .filter(
      (outline): outline is MotoOutline =>
        isRecord(outline) &&
        typeof outline.moto === 'string' &&
        outline.moto !== '' &&
        outline.moto.length <= MAX_MOTO_WORDS &&
        Array.isArray(outline.corners) &&
        outline.corners.length === 4 &&
        outline.corners.every(
          (corner: unknown) =>
            Array.isArray(corner) &&
            corner.length === 2 &&
            corner.every(
              (n: unknown) => typeof n === 'number' && n >= 0 && n <= 1,
            ),
        ),
    )
    .slice(0, MAX_MOTO_CHOICES)
}

/** How far past the photo's edge a corner may be read and still be on it. */
const EDGE_SLACK = 0.02
/** A block seen at an angle: its corners near square, its opposite sides near equal. */
const SQUARE_WITHIN = 30
const SIDES_ALIKE = 0.8
/** Big enough to tap: this part of the photo at least. */
const LEAST_AREA = 0.015
/** Two motos may overlap this part of the smaller, where the reader's edges meet. */
const MOST_OVERLAP = 0.1

/**
 * Each moto's outline on the photo, for the asker to tap theirs (user,
 * 2026-12-20), or none: drawn only when every one looks right (user's
 * choice), as the reader drew a sideways photo's skewed and across two
 * motos. Each needs its class read and four corners on the photo, making a
 * four-sided shape a block seen at an angle could be: corners near square,
 * opposite sides near equal, big enough to tap, and not over another much.
 */
export function sheetOutlines(
  classes: SheetClass[],
  size: { width: number; height: number } | null,
): MotoOutline[] {
  if (!size || classes.length < 2) return []
  const shapes: Corner[][] = []
  for (const block of classes) {
    const corners = block.corners
    if (!block.class?.trim() || !corners) return []
    const onPhoto = corners.every(
      ([x, y]) =>
        x >= -EDGE_SLACK * size.width &&
        x <= (1 + EDGE_SLACK) * size.width &&
        y >= -EDGE_SLACK * size.height &&
        y <= (1 + EDGE_SLACK) * size.height,
    )
    if (!onPhoto) return []
    const shape = corners.map(([x, y]): Corner => [
      Math.min(Math.max(x, 0), size.width),
      Math.min(Math.max(y, 0), size.height),
    ])
    if (!looksLikeABlock(shape, size)) return []
    shapes.push(shape)
  }
  for (let i = 0; i < shapes.length; i++)
    for (let j = i + 1; j < shapes.length; j++) {
      const smaller = Math.min(areaOf(shapes[i]), areaOf(shapes[j]))
      if (areaOf(overlapOf(shapes[i], shapes[j])) > MOST_OVERLAP * smaller)
        return []
    }
  const part = (n: number, whole: number) =>
    Math.round((n * 1000) / whole) / 1000
  return classes.map((block, i) => ({
    // Named as its button is, from the sheet as written: an unread moto
    // number leaves the class alone.
    moto: motoLabel(
      shown(block.class),
      shown(block.moto) === UNREAD ? null : shown(block.moto),
    ),
    corners: shapes[i].map(([x, y]): Corner => [
      part(x, size.width),
      part(y, size.height),
    ]),
  }))
}

/** Convex, corners near square, opposite sides near equal, big enough to tap. */
function looksLikeABlock(
  shape: Corner[],
  size: { width: number; height: number },
): boolean {
  const turns = shape.map((corner, i) => {
    const before = shape[(i + 3) % 4]
    const after = shape[(i + 1) % 4]
    const a: Corner = [before[0] - corner[0], before[1] - corner[1]]
    const b: Corner = [after[0] - corner[0], after[1] - corner[1]]
    const cross = a[0] * b[1] - a[1] * b[0]
    const angle =
      (Math.acos(
        (a[0] * b[0] + a[1] * b[1]) / (Math.hypot(...a) * Math.hypot(...b)),
      ) *
        180) /
      Math.PI
    return { cross, angle }
  })
  const convex =
    turns.every(({ cross }) => cross > 0) ||
    turns.every(({ cross }) => cross < 0)
  const square = turns.every(
    ({ angle }) => Math.abs(angle - 90) <= SQUARE_WITHIN,
  )
  const side = (i: number) =>
    Math.hypot(
      shape[(i + 1) % 4][0] - shape[i][0],
      shape[(i + 1) % 4][1] - shape[i][1],
    )
  const alike = (a: number, b: number) =>
    Math.min(a, b) >= SIDES_ALIKE * Math.max(a, b)
  return (
    convex &&
    square &&
    alike(side(0), side(2)) &&
    alike(side(1), side(3)) &&
    areaOf(shape) >= LEAST_AREA * size.width * size.height
  )
}

/** A shape's signed area: positive when its corners go one way round, negative the other. */
const signedArea = (shape: Corner[]) =>
  shape.reduce((sum, [x, y], i) => {
    const [nx, ny] = shape[(i + 1) % shape.length]
    return sum + x * ny - nx * y
  }, 0) / 2

const areaOf = (shape: Corner[]) => Math.abs(signedArea(shape))

/** Where two convex shapes overlap (Sutherland-Hodgman); empty when they don't. */
function overlapOf(first: Corner[], second: Corner[]): Corner[] {
  const sameWay = (shape: Corner[]) =>
    signedArea(shape) < 0 ? [...shape].reverse() : shape
  const clipper = sameWay(second)
  let shape = sameWay(first)
  for (let i = 0; i < clipper.length && shape.length > 0; i++) {
    const a = clipper[i]
    const b = clipper[(i + 1) % clipper.length]
    const inside = ([x, y]: Corner) =>
      (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0
    const crossing = (p: Corner, q: Corner): Corner => {
      const [dx, dy] = [q[0] - p[0], q[1] - p[1]]
      const [ex, ey] = [b[0] - a[0], b[1] - a[1]]
      const t = ((a[0] - p[0]) * ey - (a[1] - p[1]) * ex) / (dx * ey - dy * ex)
      return [p[0] + t * dx, p[1] + t * dy]
    }
    const before = shape
    shape = []
    before.forEach((p, j) => {
      const q = before[(j + 1) % before.length]
      if (inside(p)) shape.push(p)
      if (inside(p) !== inside(q)) shape.push(crossing(p, q))
    })
  }
  return shape
}

/** A sheet's lane columns, one for each moto. */
const MOTO_LANES = [
  (rider: SheetRider) => rider.lane_1st,
  (rider: SheetRider) => rider.lane_2nd,
  (rider: SheetRider) => rider.lane_3rd,
] as const

/** The places that transfer, from 1st: "the winner", "the top 3". */
const topOf = (count: number) =>
  count === 1 ? 'the winner' : `the top ${count}`

/** What starts the line saying how a class is raced, for Moto to find. */
export const RACED_LABEL = "How it's raced"

const TOTAL_POINTS = /^total\s*points$/i
const TRANSFER = /^([1-8])\s*-\s*([1-8])\s*to\s+main$/i

/**
 * How a class is raced, from its qualifiers by rulebook XIII, so a rider
 * knows what to do in the race (user, 2026-12-21). In a class of 4 to 8 in
 * one group, the counts tell the two transfer systems apart: one rider
 * short of all under Transfer, every rider under Lane Selection Transfer.
 */
function racedLine(sheet: SheetClass): string | null {
  const qualifiers = sheet.qualifiers?.trim().replace(/\s+/g, ' ') ?? ''
  if (TOTAL_POINTS.test(qualifiers))
    return `${RACED_LABEL}: total points (rulebook XIII): every rider races three motos, 1 point for 1st, 2 for 2nd and so on; lowest total wins, no main. On this sheet, the third moto's lane is the 3rd lane; with no 3rd lane, it's the main lane, as the third moto runs with the mains.`
  const transfer = TRANSFER.exec(qualifiers)
  if (!transfer) return null
  const [first, second] = [Number(transfer[1]), Number(transfer[2])]
  const count = ridersIn(sheet)
  const small = sheet.groups?.trim() === '1' && count >= 4 && count <= 8
  return [
    `${RACED_LABEL}: transfer (rulebook XIII): ${topOf(first)} of the 1st moto ${first === 1 ? 'goes' : 'go'} to the main, then ${topOf(second)} of the rest in the 2nd; a rider who transfers sits out until the main.`,
    ...(small && first + second === count
      ? [
          'Every rider transfers (Lane Selection Transfer): main gate picks go in transfer order.',
        ]
      : []),
    ...(small && first + second === count - 1
      ? ["One rider doesn't transfer, and gets last place main points."]
      : []),
  ].join(' ')
}

/** One rider's line: who, their bike number, where from, their own group and their lanes. */
function riderLine(rider: SheetRider): string {
  const where = [rider.type?.trim(), plain(rider.hometown)]
    .filter(Boolean)
    .join(', ')
  const group = ownGroup(rider.age_prof)
  const ageProf = rider.age_prof?.trim()
  // Lanes in moto order, up to the last one read: "lanes ?, 5" when the
  // 1st moto's couldn't be read.
  const read = MOTO_LANES.map((lane) => lane(rider)?.trim() || null)
  const last = read.findLastIndex((lane) => lane !== null)
  const lanes = read
    .slice(0, last + 1)
    .map((lane) => lane ?? UNREAD)
    .join(', ')
  return [
    `- ${plain(rider.name) ?? NAME_NOT_READ}, ${bikeNumber(rider)}`,
    where ? ` (${where})` : '',
    ': ',
    ageProf
      ? `${ageProf}${group ? `, own group ${group}` : ''}`
      : SKILL_NOT_READ,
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
 * rather than left to Moto to spot (user, 2026-12-16). Nothing when the
 * class's name isn't an age group, rather than call everyone moved.
 */
function movedLine(sheet: SheetClass): string | null {
  const name = sheet.class?.trim().replace(/\s+/g, ' ')
  if (!name || !AGE_GROUP.test(name)) return null
  const riders = (sheet.riders ?? []).map((rider) => ({
    who: riderName(rider),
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
      const raced = racedLine(sheet)
      const head = [
        `Race at track ${shown(sheet.track)} on ${shown(sheet.date)}: class ${shown(sheet.class)}`,
        `moto ${shown(sheet.moto)}`,
        `${groups} group${groups === '1' ? '' : 's'}`,
        `${shown(sheet.riders_count)} riders`,
        // Understood, the qualifiers are said in full on the next line: as
        // read, "1 - 2 To Main" was taken for the top two.
        ...(raced ? [] : [`qualifiers ${shown(sheet.qualifiers)}`]),
        ...(sheet.main_gates?.trim()
          ? [`main gates ${sheet.main_gates.trim()}`]
          : []),
      ].join(', ')
      const moved = movedLine(sheet)
      const moveUp = moveUpLine(sheet)
      const points = pointsLine(sheet)
      return [
        head,
        ...(raced ? [raced] : []),
        ...(moved ? [moved] : []),
        ...(moveUp ? [moveUp] : []),
        ...(points ? [points] : []),
        ...(sheet.riders ?? []).map(riderLine),
      ].join('\n')
    })
    .join('\n\n')
}
