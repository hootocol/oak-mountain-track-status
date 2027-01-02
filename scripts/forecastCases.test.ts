import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { OpenChance, openChances, type DayChance } from '../shared/trackDrying'
import type { RainDay } from '../shared/weather'
import {
  CASES_SHOWN,
  CaseKind,
  answersOf,
  forecastCases,
  forecastReport,
  type Rules,
} from './forecastCases'

// A forecast change made from the app keeps every rule it wasn't asked to
// change (user, 2026-12-14: "changes to the algorithm through the app will
// never lose logic that has not been changed"): the same weather, run through
// the rules before and after, and every answer that moved, shown.
describe("the forecast's answers on a fixed set of weather", () => {
  const cases = forecastCases()
  const before = answersOf(openChances)

  it('names each case once, and has every kind', () => {
    expect(new Set(cases.map(({ name }) => name)).size).toBe(cases.length)
    expect(new Set(cases.map(({ kind }) => kind))).toEqual(
      new Set(Object.values(CaseKind)),
    )
  })

  it('gives each case its answer and reason for today and the 5 days ahead', () => {
    expect(Object.keys(before)).toHaveLength(cases.length)
    for (const said of Object.values(before)) expect(said).toHaveLength(6)
    const [chance, why] =
      before['1 in of rain 1 day ago, 65°F every day, cloudy and calm'][0]
    expect(chance).toBe(OpenChance.LIKELY_CLOSED)
    expect(why).toContain('1 in of rain')
  })

  // Small edits to the rules, each one a rule a change could lose by
  // accident: the cases must catch every one (review, 2026-12-14). Numbers
  // are found by pattern, so a change to one doesn't break this; a rule
  // rewritten will, and then its edit here is rewritten to match. These
  // tests aren't in the site's own run (vitest.config.ts), which a forecast
  // change made from the app must pass and can't change them for.
  type Edit = [
    what: string,
    from: string | RegExp,
    to: string | ((...m: string[]) => string),
  ]
  const EDITS: Edit[] = [
    [
      'the wetting limit',
      /(WETTING_IN: Record<Warmth, number> = \{\s*hot: )(0\.\d+)/,
      (_, start, n) => `${start}${Number(n) + 0.01}`,
    ],
    [
      'the limit on a sunny or windy day',
      /(WETTING_IN_SUNNY_OR_WINDY: Record<Warmth, number> = \{\s*hot: )(0\.\d+)/,
      (_, start, n) => `${start}${Number(n) + 0.01}`,
    ],
    [
      'the limit on a day that barely dries',
      /(WETTING_IN_SLOW: Record<Warmth, number> = \{\s*hot: )(0\.\d+)/,
      (_, start, n) => `${start}${Number(n) + 0.01}`,
    ],
    [
      'what counts as barely drying',
      /SLOW_DRYING_IN = ([\d.]+)/,
      (_, n) => `SLOW_DRYING_IN = ${Number(n) + 0.01}`,
    ],
    [
      'a day at the barely-dry limit',
      'day.evaporation <= SLOW_DRYING_IN',
      'day.evaporation < SLOW_DRYING_IN',
    ],
    [
      'sunny or windy winning over barely drying',
      '&&\n  !sunnyOrWindy(day)',
      '',
    ],
    [
      'what counts as sunny',
      /SUNNY_HOURS = (\d+)/,
      (_, n) => `SUNNY_HOURS = ${Number(n) + 4}`,
    ],
    [
      'what counts as windy',
      /WINDY_MPH = (\d+)/,
      (_, n) => `WINDY_MPH = ${Number(n) + 6}`,
    ],
    ['the hot limit', 'high >= HOT_F', 'high > HOT_F'],
    ['the cold limit', 'high <= COLD_F', 'high < COLD_F'],
    [
      'the daily drain',
      /DRAIN_PER_DAY = ([\d.]+)/,
      (_, n) => `DRAIN_PER_DAY = ${Number(n) + 0.1}`,
    ],
    [
      'the pull of evaporation',
      /PULL_PER_INCH = ([\d.]+)/,
      (_, n) => `PULL_PER_INCH = ${Number(n) + 1}`,
    ],
    [
      "a mild day's typical evaporation",
      /mild: (0\.1\d\d),/,
      (_, n) => `mild: ${Number(n) + 0.05},`,
    ],
    [
      'the forecast evaporation',
      '(day.evaporation ?? TYPICAL_EVAPORATION',
      '(TYPICAL_EVAPORATION',
    ],
    [
      'the either-way level on a day that barely dries',
      /EITHER_WAY_IN_SLOW = ([\d.]+)/,
      (_, n) => `EITHER_WAY_IN_SLOW = ${Number(n) + 0.1}`,
    ],
    [
      'the closed level',
      /CLOSED_IN = ([\d.]+)/,
      (_, n) => `CLOSED_IN = ${Number(n) + 0.1}`,
    ],
    [
      'the either-way level',
      /EITHER_WAY_IN = ([\d.]+)/,
      (_, n) => `EITHER_WAY_IN = ${Number(n) + 0.1}`,
    ],
    [
      'rain counted in full',
      /FULL_RAIN_PERCENT = (\d+)/,
      (_, n) => `FULL_RAIN_PERCENT = ${Number(n) + 20}`,
    ],
    ['rain fallen today', 'day.date === today ? Math.min', 'false ? Math.min'],
    ['rain measured today', ', day.fell ?? 0)', ', 0)'],
    [
      'the either-way level for rain measured on a day that barely dries',
      /MAY_BE_WET_IN_SLOW = ([\d.]+)/,
      (_, n) => `MAY_BE_WET_IN_SLOW = ${Number(n) + 0.01}`,
    ],
    [
      'rain measured at that level',
      'measuredToday >= MAY_BE_WET_IN_SLOW',
      'measuredToday > MAY_BE_WET_IN_SLOW',
    ],
    [
      'rain measured last night said as overnight',
      "fellToday !== null ? 'has fallen today' : 'overnight'",
      "'has fallen today'",
    ],
    [
      'enough rain measured today closing it',
      'fellToday !== null && fellToday >= wetting',
      'false',
    ],
    [
      "a day's own doubtful rain",
      'const ownDoubt = doubted ? likely + maybe : 0',
      'const ownDoubt = 0',
    ],
    ['rain today', 'day.date < today ||', 'day.date <= today ||'],
    [
      'a night ahead',
      'date === today || likely >= LIKELY_RAIN_PERCENT',
      'date === today',
    ],
    ['the chance before a night ahead', 'before?.chance ?? 0', '0'],
    ["a night ahead's own chance", 'day.chance ?? 0)', '0)'],
    ['a fair chance', 'likely >= FAIR_RAIN_PERCENT', 'likely > 100'],
    [
      'an amount not known',
      '(day.rain === null || day.rain >= wetting)',
      '(false || day.rain >= wetting)',
    ],
    [
      'a night not known',
      'day.nightRain !== null && day.nightRain >= wetting',
      '(day.nightRain ?? 9) >= wetting',
    ],
    [
      'a missing high',
      'high === null\n    ? Warmth.MILD',
      'high === null\n    ? Warmth.COLD',
    ],
    ['rain left from before', 'const kept = keeps(day)', 'const kept = 0'],
    ['rain not known', 'addDays(date, -LONGEST_DRYING)', 'addDays(date, -1)'],
    [
      'a chance not known',
      'day.chance !== null && day.chance < FAIR_RAIN_PERCENT',
      '(day.chance ?? 0) < FAIR_RAIN_PERCENT',
    ],
    [
      'a reason',
      'the track likely needs more drying time',
      'it needs more drying time',
    ],
  ]
  const rules = readFileSync('shared/trackDrying.ts', 'utf8').replace(
    /\r\n/g,
    '\n',
  )
  // The edited copy goes outside the repo, so one left by a run cut short
  // can't be shipped; its imports of code are pointed back at shared/.
  const trackTime = pathToFileURL(resolve('shared/trackTime.ts')).href
  const weather = pathToFileURL(resolve('shared/weather.ts')).href
  const scratch = mkdtempSync(join(tmpdir(), 'forecast-cases-'))
  afterAll(() => rmSync(scratch, { recursive: true, force: true }))

  it.each(EDITS)('catches a change to %s', async (what, from, to) => {
    const found =
      typeof from === 'string'
        ? rules.split(from).length - 1
        : (rules.match(new RegExp(from, 'g')) ?? []).length
    expect(found, `"${what}" is in the rules once`).toBe(1)
    const edited = rules
      .replace(from, to as string)
      .replace("from './trackTime'", `from '${trackTime}'`)
      .replace("from './weather'", `from '${weather}'`)
    expect(edited).not.toBe(rules)
    const copy = join(scratch, `${EDITS.findIndex(([w]) => w === what)}.ts`)
    writeFileSync(copy, edited)
    const { openChances: changed } = (await import(
      /* @vite-ignore */ pathToFileURL(copy).href
    )) as { openChances: Rules }
    expect(forecastReport(before, answersOf(changed))).not.toMatch(
      /none of .* gives a different answer or reason/,
    )
  })

  it('says none changed when the rules give the same answers and reasons', () => {
    expect(forecastReport(before, answersOf(openChances))).toBe(
      `**What changes in the forecast:** none of the ${cases.length.toLocaleString('en-US')} weather cases (a sample of the weather the track sees, not every possible day) gives a different answer or reason.`,
    )
  })

  /**
   * The rules, but 0.05 in overnight on a 65°F day: unsure, not open. Open
   * before in every sky, a day that barely dries too (user, 2027-01-02:
   * from 0.1 in, such a day could already go either way).
   */
  const changedAt005: Rules = (days, today) =>
    openChances(days, today).map((chance) => {
      const day = days.find(({ date }) => date === today)
      return day?.nightRain === 0.05 && day.high === 65
        ? { ...chance, chance: OpenChance.UNSURE }
        : chance
    })

  it('names each case whose answer moved, and only those, by kind', () => {
    // As above, but only on sunny, windy days.
    const changed = (days: readonly RainDay[], today: string): DayChance[] =>
      days[0].sunHours === 9 && days[0].windMph === 20
        ? changedAt005(days, today)
        : openChances(days, today)
    const report = forecastReport(before, answersOf(changed))
    expect(report).toMatch(
      /^\*\*What changes in the forecast:\*\* 1 of the .* give a different answer\. By kind: rain overnight 1\.$/m,
    )
    expect(report.split('\n').filter((l) => l.startsWith('- '))).toEqual([
      expect.stringMatching(
        /^- 0\.05 in overnight before today, 65°F every day, sunny and windy: today likely open → could go either way;/,
      ),
    ])
    expect(report).toContain(
      'Every other case gives the same answer and reason as before.',
    )
  })

  it('lists the cases with the most days moved first, at most so many', () => {
    // Today closed in every case, and every day closed at 90°F, which comes
    // last among the cases.
    const closing: Rules = (days, today) =>
      openChances(days, today).map((chance) =>
        chance.date === today || days[0].high === 90
          ? { ...chance, chance: OpenChance.LIKELY_CLOSED }
          : chance,
      )
    const report = forecastReport(before, answersOf(closing))
    const listed = report.split('\n').filter((line) => line.startsWith('- '))
    expect(listed).toHaveLength(CASES_SHOWN)
    // A dry week at 90°F: every one of its 6 days moved.
    expect(listed[0]).toMatch(/^- No rain, 90°F every day: (.*; ){5}/)
    expect(report).toMatch(/…and more: [\d,]+ in all\./)
  })

  it('counts the cases whose answer stayed but whose reason changed', () => {
    const reworded: Rules = (days, today) =>
      openChances(days, today).map((chance) => ({
        ...chance,
        why: chance.why.replace('dried out', 'dried'),
      }))
    const report = forecastReport(before, answersOf(reworded))
    expect(report).toMatch(
      /none of .* gives a different answer\.\n\n[\d,]+ more give the same answer with a different reason, such as:/,
    )
    expect(report).toContain('"The track should have dried out, from')
  })

  it('lists a case once when every sky moved it the same way', () => {
    const report = forecastReport(before, answersOf(changedAt005))
    expect(report).toContain(
      '- 0.05 in overnight before today, 65°F every day, any sun or wind: today likely open → could go either way',
    )
  })

  it('shows rules that fail on some weather as moved, not as no change', () => {
    const failing: Rules = (days, today) => {
      if (days.some((day) => day.rain === null)) throw new Error('no rain')
      return openChances(days, today)
    }
    expect(forecastReport(before, answersOf(failing))).toMatch(
      /- Rain not known 1 day ago, 38°F every day: today could go either way → no answer \(the rules failed\)/,
    )
  })

  it('says so when a case has no answer now', () => {
    const after = { ...answersOf(openChances) }
    delete after['1 in of rain 1 day ago, 65°F every day, cloudy and calm']
    expect(forecastReport(before, after)).toContain(
      '- 1 in of rain 1 day ago, 65°F every day, cloudy and calm: no answer now',
    )
  })
})
