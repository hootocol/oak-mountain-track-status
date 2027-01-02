import {
  CHANCE_WORDS,
  openChances,
  type DayChance,
} from '../shared/trackDrying'
import type { RainDay } from '../shared/weather'

/**
 * A fixed set of weather, run through the Track forecast's rules before and
 * after a change made from the admin page, so every answer that moved is
 * shown to the operator before they approve it (user, 2026-12-14: "changes to
 * the algorithm through the app will never lose logic that has not been
 * changed"). The cases are a sample of the weather the track sees, chosen to
 * reach each of the rules' branches and limits: not every possible day. The
 * workflow runs this file as it was before the change, which may not touch
 * `scripts/`.
 */

/** The rules, as `openChances` takes them. */
export type Rules = (days: readonly RainDay[], today: string) => DayChance[]

/** A day's answer: its chance, then why. */
type Answer = [chance: string, why: string]

/** Each case's answers, today and the 5 days ahead, by its name. */
export type Answers = Record<string, Answer[]>

/** The most changed cases listed; the rest are counted. */
export const CASES_SHOWN = 25
/** Cases listed whose answer is the same but its reason isn't. */
const REASONS_SHOWN = 3

const TODAY = '2026-06-17'
const DAYS_BACK = 7
const DAYS_AHEAD = 5

/** °F: each side of the cold and hot limits, and well inside each warmth. */
const HIGHS = [38, 40, 41, 45, 55, 65, 75, 79, 80, 90]
const RAIN_IN = [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.75, 1, 1.5, 2]
const NIGHT_IN = [
  0.05, 0.1, 0.15, 0.19, 0.2, 0.21, 0.24, 0.25, 0.29, 0.3, 0.34, 0.35, 0.4, 0.5,
  1,
]
const AHEAD_IN = [0.1, 0.2, 0.3, 0.5, 1]
const PERCENTS = [20, 30, 45, 60, 80]
const IN_A_ROW_IN = [0.1, 0.2, 0.3, 0.5]
const WARMING_IN = [0.3, 0.6, 1.2]
const WARMING_F = [45, 65, 85]

/**
 * Sunshine, wind and the forecast's evaporation on every day of a case; the
 * plain sky has no evaporation, so its days dry at the typical day's for
 * their warmth.
 */
const SKIES = [
  // Just over the drying that barely dries (user, 2027-01-02), so a raised
  // limit moves it; gray and still at it, so a limit that leaves it out
  // does, and cloudy and windy at it too, where windy wins.
  { name: 'cloudy and calm', sunHours: 1, windMph: 5, evaporation: 0.035 },
  { name: 'gray and still', sunHours: 0, windMph: 3, evaporation: 0.03 },
  { name: 'sunny and calm', sunHours: 9, windMph: 5, evaporation: 0.08 },
  { name: 'cloudy and windy', sunHours: 1, windMph: 20, evaporation: 0.03 },
  { name: 'sunny and windy', sunHours: 9, windMph: 20, evaporation: 0.12 },
]
const PLAIN_SKY: Sky = { sunHours: 5, windMph: 8, evaporation: null }
const GRAY_SKY = SKIES.find(({ name }) => name === 'gray and still')!
type Sky = Pick<RainDay, 'sunHours' | 'windMph' | 'evaporation'>

/** What each case is about, for counting what moved. */
export const CaseKind = {
  DRY: 'no rain',
  BACK: 'rain days before',
  OVERNIGHT: 'rain overnight',
  TODAY: 'rain today',
  AHEAD: 'rain forecast',
  IN_A_ROW: 'wet days in a row',
  WARMING: 'warmth changing',
  NOT_KNOWN: 'readings not known',
} as const
export type CaseKind = (typeof CaseKind)[keyof typeof CaseKind]

export interface ForecastCase {
  name: string
  kind: CaseKind
  days: RainDay[]
}

const dateOf = (n: number) =>
  new Date(Date.parse(`${TODAY}T12:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10)

/** A week back to 5 days ahead, dry at `high` unless `over` says. */
function days(
  high: number,
  over: Record<number, Partial<RainDay>> = {},
  sky: Sky = PLAIN_SKY,
): RainDay[] {
  return Array.from({ length: DAYS_BACK + 1 + DAYS_AHEAD }, (_, i) => {
    const n = i - DAYS_BACK
    return {
      date: dateOf(n),
      rain: 0,
      high,
      chance: 0,
      nightRain: 0,
      sunHours: sky.sunHours,
      windMph: sky.windMph,
      evaporation: sky.evaporation,
      ...over[n],
    }
  })
}

const ago = (n: number) => `${n} day${n === 1 ? '' : 's'} ago`
const ahead = (n: number) => (n === 1 ? 'tomorrow' : `in ${n} days`)
const every = (high: number) => `${high}°F every day`

/** Every case, named in plain words. */
export function forecastCases(): ForecastCase[] {
  const cases: ForecastCase[] = []
  const add = (kind: CaseKind, name: string, weather: RainDay[]) =>
    cases.push({ name, kind, days: weather })
  for (const high of HIGHS) {
    const at = every(high)
    add(CaseKind.DRY, `No rain, ${at}`, days(high))
    for (const sky of SKIES) {
      const weather = `${at}, ${sky.name}`
      for (let back = 1; back <= DAYS_BACK; back++)
        for (const rain of RAIN_IN)
          add(
            CaseKind.BACK,
            `${rain} in of rain ${ago(back)}, ${weather}`,
            days(high, { [-back]: { rain } }, sky),
          )
      for (const nightRain of NIGHT_IN)
        add(
          CaseKind.OVERNIGHT,
          `${nightRain} in overnight before today, ${weather}`,
          days(high, { 0: { nightRain } }, sky),
        )
    }
    for (const later of [1, 2, 3]) {
      for (const nightRain of [0.2, 0.25, 0.3, 0.5])
        for (const chance of PERCENTS)
          for (const on of ['the day before', 'that day'] as const)
            add(
              CaseKind.OVERNIGHT,
              `${nightRain} in overnight before ${ahead(later)} at a ${chance}% chance ${on}, ${at}`,
              days(
                high,
                on === 'that day'
                  ? { [later]: { nightRain, chance } }
                  : {
                      [later - 1]: { chance },
                      [later]: { nightRain, chance: 0 },
                    },
              ),
            )
      for (const rain of AHEAD_IN)
        for (const chance of PERCENTS)
          add(
            CaseKind.AHEAD,
            `${rain} in at a ${chance}% chance ${ahead(later)}, ${at}`,
            days(high, { [later]: { rain, chance } }),
          )
    }
    for (const rain of AHEAD_IN)
      for (const chance of PERCENTS)
        add(
          CaseKind.TODAY,
          `${rain} in at a ${chance}% chance today, ${at}`,
          days(high, { 0: { rain, chance } }),
        )
    // Rain already fallen overnight counts in full, whatever its chance was.
    for (const nightRain of [0.3, 0.6])
      for (const chance of [20, 45])
        add(
          CaseKind.TODAY,
          `${nightRain} in fallen overnight before today at a ${chance}% chance, ${at}`,
          days(high, { 0: { nightRain, rain: nightRain, chance } }),
        )
    // Rain measured nearby so far today counts in full too (user,
    // 2027-01-02), on a plain day and one that barely dries.
    for (const sky of [PLAIN_SKY, GRAY_SKY])
      for (const fell of [0.15, 0.2, 0.3, 0.6])
        add(
          CaseKind.TODAY,
          `${fell} in measured nearby so far today at a 10% chance, ${at}${sky === GRAY_SKY ? ', gray and still' : ''}`,
          days(high, { 0: { rain: fell, fell, chance: 10 } }, sky),
        )
    // From 0.1 in measured, a day that barely dries could go either way,
    // and as last night's when that's all of it (user, 2027-01-02).
    for (const fell of [0.09, 0.1])
      for (const night of [false, true])
        add(
          CaseKind.TODAY,
          `${fell} in measured nearby${night ? ' overnight' : ' so far today'} at a 10% chance, ${at}, gray and still`,
          days(
            high,
            {
              0: { rain: fell, fell, nightRain: night ? fell : 0, chance: 10 },
            },
            GRAY_SKY,
          ),
        )
    // A day's own doubtful rain, on top of rain the day before.
    for (const rain of [0.3, 0.6])
      for (const chance of [20, 45, 55])
        add(
          CaseKind.AHEAD,
          `1 in of rain 1 day ago, then ${rain} in at a ${chance}% chance tomorrow, ${at}`,
          days(high, { [-1]: { rain: 1 }, 1: { rain, chance } }),
        )
    for (const first of IN_A_ROW_IN)
      for (const second of IN_A_ROW_IN)
        add(
          CaseKind.IN_A_ROW,
          `${first} in 2 days ago then ${second} in 1 day ago, ${at}`,
          days(high, { [-2]: { rain: first }, [-1]: { rain: second } }),
        )
    for (let back = 1; back <= DAYS_BACK; back++)
      add(
        CaseKind.NOT_KNOWN,
        `Rain not known ${ago(back)}, ${at}`,
        days(high, { [-back]: { rain: null } }),
      )
    add(
      CaseKind.NOT_KNOWN,
      `0.5 in of rain 1 day ago, sunshine and wind not known, ${at}`,
      days(
        high,
        { [-1]: { rain: 0.5 } },
        { sunHours: null, windMph: null, evaporation: null },
      ),
    )
    for (const chance of [30, 60, 80])
      add(
        CaseKind.NOT_KNOWN,
        `Rain amount not known at a ${chance}% chance tomorrow, ${at}`,
        days(high, { 1: { rain: null, chance } }),
      )
    add(
      CaseKind.NOT_KNOWN,
      `0.3 in tomorrow, its chance not known, ${at}`,
      days(high, { 1: { rain: 0.3, chance: null } }),
    )
    add(
      CaseKind.NOT_KNOWN,
      `No rain tomorrow, its chance not known, ${at}`,
      days(high, { 1: { chance: null } }),
    )
    for (const later of [0, 1])
      add(
        CaseKind.NOT_KNOWN,
        `Rain overnight before ${later === 0 ? 'today' : 'tomorrow'} not known, ${at}`,
        days(high, { [later]: { nightRain: null } }),
      )
    for (const [first, second] of [
      [0.3, 0.3],
      [0.6, 0.3],
      [1.2, 0.6],
    ])
      for (const gap of [1, 2])
        add(
          CaseKind.IN_A_ROW,
          `${first} in ${ago(3 + gap)}, dry, then ${second} in ${ago(2)}, ${at}`,
          days(high, { [-(3 + gap)]: { rain: first }, [-2]: { rain: second } }),
        )
  }
  for (const rain of WARMING_IN)
    for (const was of WARMING_F)
      for (const now of WARMING_F)
        add(
          CaseKind.WARMING,
          `${rain} in of rain ${ago(2)} at ${was}°F, then ${now}°F`,
          days(now, { [-2]: { rain, high: was }, [-1]: { high: was } }),
        )
  for (const rain of [0.22, 0.3, 0.6, 1.2]) {
    add(
      CaseKind.NOT_KNOWN,
      `${rain} in of rain ${ago(1)}, its high not known, then 65°F`,
      days(65, { [-1]: { rain, high: null } }),
    )
    add(
      CaseKind.NOT_KNOWN,
      `${rain} in of rain ${ago(2)} at 65°F, the next day's high not known`,
      days(65, { [-2]: { rain }, [-1]: { high: null } }),
    )
  }
  return cases
}

/** A case the rules failed on: its answer for each day. */
const FAILED = 'failed'

/** Each case's answers under `rules`, today first. */
export function answersOf(rules: Rules = openChances): Answers {
  const answers: Answers = {}
  for (const { name, days: weather } of forecastCases()) {
    let said: DayChance[]
    try {
      said = rules(weather, TODAY)
    } catch (error) {
      // New rules that fail on some weather: shown as moved, not lost.
      answers[name] = Array.from({ length: DAYS_AHEAD + 1 }, () => [
        FAILED,
        String(error),
      ])
      continue
    }
    answers[name] = Array.from({ length: DAYS_AHEAD + 1 }, (_, n) => {
      const day = said.find((chance) => chance.date === dateOf(n))
      return day ? [day.chance, day.why] : ['none', '']
    })
  }
  return answers
}

const dayWord = (n: number) => (n === 0 ? 'today' : ahead(n))
const word = (chance: string) =>
  chance === FAILED
    ? 'no answer (the rules failed)'
    : ((CHANCE_WORDS as Record<string, string>)[chance] ?? chance)
const count = (n: number) => n.toLocaleString('en-US')

interface Moved {
  name: string
  /** The days whose answer moved, in words; none when only a reason did. */
  days: string[]
  /** A reason that moved, on a day whose answer didn't. */
  reason: string | null
}

/** What moved in one case, or null when nothing did. */
function moved(
  name: string,
  was: Answer[],
  now: Answer[] | undefined,
): Moved | null {
  if (now === undefined) return { name, days: ['no answer now'], reason: null }
  const days: string[] = []
  let reason: string | null = null
  was.forEach(([chance, why], n) => {
    const [nowChance, nowWhy] = now[n] ?? ['none', '']
    if (chance !== nowChance)
      days.push(`${dayWord(n)} ${word(chance)} → ${word(nowChance)}`)
    else if (why !== nowWhy && reason === null)
      reason = `${dayWord(n)}: "${why}" → "${nowWhy}"`
  })
  return days.length > 0 || reason !== null ? { name, days, reason } : null
}

const SKY_PART = new RegExp(`, (${SKIES.map(({ name }) => name).join('|')})$`)
const ANY_SKY = 'any sun or wind'

/**
 * The cases to list, in order: where every sky moved a case the same way,
 * once, with its sky said as any, so the list shows more kinds of weather.
 */
function listed(answers: readonly Moved[]): Moved[] {
  const same = new Map<string, number>()
  const keyOf = ({ name, days }: Moved) =>
    `${name.replace(SKY_PART, '')}|${days.join('; ')}`
  for (const each of answers)
    if (SKY_PART.test(each.name))
      same.set(keyOf(each), (same.get(keyOf(each)) ?? 0) + 1)
  const shown = new Set<string>()
  return answers.flatMap((each) => {
    if (same.get(keyOf(each)) !== SKIES.length) return [each]
    if (shown.has(keyOf(each))) return []
    shown.add(keyOf(each))
    return [{ ...each, name: each.name.replace(SKY_PART, `, ${ANY_SKY}`) }]
  })
}

/**
 * The forecast's answers before and after a change, for the operator: the
 * cases whose answer moved, most days moved first (the first CASES_SHOWN,
 * then how many more), how many of each kind, and how many kept their answer
 * with a different reason. Markdown, as the admin page shows a change's
 * summary.
 */
export function forecastReport(before: Answers, after: Answers): string {
  const kinds = new Map(forecastCases().map(({ name, kind }) => [name, kind]))
  const names = Object.keys(before)
  const all = names.flatMap(
    (name) => moved(name, before[name], after[name]) ?? [],
  )
  const answers = all
    .filter(({ days }) => days.length > 0)
    .sort((a, b) => b.days.length - a.days.length)
  const reasons = all.filter(({ days }) => days.length === 0)
  const heading = '**What changes in the forecast:**'
  const sample = `the ${count(names.length)} weather cases (a sample of the weather the track sees, not every possible day)`
  if (all.length === 0)
    return `${heading} none of ${sample} gives a different answer or reason.`
  const lines: string[] = []
  if (answers.length === 0)
    lines.push(`${heading} none of ${sample} gives a different answer.`)
  else {
    const byKind = new Map<string, number>()
    for (const { name } of answers) {
      const kind = kinds.get(name) ?? 'other'
      byKind.set(kind, (byKind.get(kind) ?? 0) + 1)
    }
    const more = listed(answers).length - CASES_SHOWN
    lines.push(
      `${heading} ${count(answers.length)} of ${sample} give a different answer. By kind: ${[
        ...byKind,
      ]
        .map(([kind, n]) => `${kind} ${count(n)}`)
        .join(', ')}.`,
      '',
      ...listed(answers)
        .slice(0, CASES_SHOWN)
        .map(({ name, days }) => `- ${name}: ${days.join('; ')}`),
      ...(more > 0 ? ['', `…and more: ${count(answers.length)} in all.`] : []),
    )
  }
  if (reasons.length > 0)
    lines.push(
      '',
      `${count(reasons.length)} more give the same answer with a different reason, such as:`,
      '',
      ...reasons
        .slice(0, REASONS_SHOWN)
        .map(({ name, reason }) => `- ${name}, ${reason}`),
    )
  lines.push('', 'Every other case gives the same answer and reason as before.')
  return lines.join('\n')
}
