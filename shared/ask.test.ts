import { PlannedForecast } from './outlook'
import { describe, expect, it } from 'vitest'
import {
  ASK_RULES,
  BARRY_NOBLES,
  FORECAST_RULES_TAG,
  AskProblem,
  BIKE_SHOP,
  MAX_QUESTION,
  RACE_POINTS,
  TRACK_GUIDE,
  BIKE_SIZES,
  BIKE_SIZE_HEIGHTS,
  questionProblem,
  trackFacts,
  type TrackFacts,
} from './ask'
import { CONTACT } from './contact'
import { DIRECTION_STEPS } from './place'
import { MEMBERSHIP_NOTE, RIDER_GEAR, RacePoints } from './races'
import { RaceState, TrackStatus, type Race, ClinicKind } from './track'
import type { BmxEvent } from './usaBmxEvents'
import { Sky } from './weather'
import { newClinic } from './clinics'

// Noon at the track on Friday, December 18, 2026.
const NOW = new Date('2026-12-18T18:00:00Z')

const race = (date: string, more: Partial<Race> = {}): Race => ({
  date,
  practiceStart: '12:00',
  practiceEnd: '13:30',
  clinics: [],
  name: null,
  fee: 10,
  points: RacePoints.SINGLE,
  state: RaceState.ON,
  postponedTo: null,
  makeupFor: null,
  ...more,
})

const facts = (more: Partial<TrackFacts> = {}) =>
  trackFacts({
    now: NOW,
    status: null,
    races: [],
    practice: null,
    closures: [],
    weather: null,
    planned: [],
    otherRaces: null,
    ...more,
  })

describe('a question', () => {
  it('has to say something', () => {
    expect(questionProblem('')).toBe(AskProblem.EMPTY)
    expect(questionProblem('   ')).toBe(AskProblem.EMPTY)
    expect(questionProblem(undefined)).toBe(AskProblem.EMPTY)
    expect(questionProblem(42)).toBe(AskProblem.EMPTY)
  })

  it('has to be short', () => {
    expect(questionProblem('a'.repeat(MAX_QUESTION))).toBeNull()
    expect(questionProblem('a'.repeat(MAX_QUESTION + 1))).toBe(AskProblem.LONG)
  })

  it('is fine as a question', () => {
    expect(questionProblem("When's the next clinic?")).toBeNull()
  })
})

describe('what the track guide says', () => {
  it('says only the first single point race is free (user, 2026-12-13)', () => {
    expect(TRACK_GUIDE).not.toMatch(/first race/i)
    expect(MEMBERSHIP_NOTE).toBe(
      'Your first single point race is free. After that, a USA BMX membership is required.',
    )
  })

  // Read it to me is gone (user, 2026-12-17), so answers aren't shaped for it.
  it("doesn't tell Moto its answers may be read aloud", () => {
    expect(ASK_RULES).not.toContain('read aloud')
    // Riders still often speak their questions, with the keyboard's microphone.
    expect(ASK_RULES).toContain('They often speak the question into a phone')
  })

  // "Make sure moto knows exactly how the forecast is calculated. When asked
  // he should explain in detail" (user, 2026-12-18).
  it('explains in detail how the track forecast is worked out, from the rules as they are', () => {
    expect(ASK_RULES).toContain(`<${FORECAST_RULES_TAG}>`)
    expect(ASK_RULES).toMatch(/explain it in detail/)
    // It has no meter levels or rain amounts to work from (second review).
    expect(ASK_RULES).toContain(
      "Don't work out the meter's level or a day's rain yourself",
    )
    expect(ASK_RULES).toContain('unless a rule below allows more')
  })

  // Moto must never tell a rider the gear isn't needed just to ride (user,
  // 2026-12-17): recommended every ride, required at sanctioned events.
  // Gloves added as recommended gear, a way to avoid injury (user, 2026-12-29).
  it('always encourages long sleeves, long pants and closed-toed shoes, and gloves', () => {
    expect(RIDER_GEAR).toBe(
      "Wear long sleeves, long pants and closed-toed shoes every time you ride, for safety. They're required at races and other sanctioned events. Gloves are recommended, not required: they help avoid hand injuries in a fall.",
    )
    expect(ASK_RULES).toContain(
      "- Gloves: recommend them as a way to avoid injury, as they help avoid hand injuries in a fall. Never say they're required.",
    )
    // Live, Moto said "a full-face helmet is required to race", from what it
    // knows: either is fine at Oak Mountain (user, 2026-12-29).
    expect(TRACK_GUIDE).toContain(
      'An open-face or full-face helmet is fine, to ride or to race; full-face is recommended.',
    )
    expect(ASK_RULES).toContain(
      '- Helmets: an open-face or a full-face helmet is fine, to ride or to race. Never say a full-face helmet is required.',
    )
    // Said once, in the gear line, not again after the helmets.
    expect(TRACK_GUIDE).not.toContain(
      'Gloves are recommended but not required.',
    )
    expect(ASK_RULES).toContain(
      "- Long sleeves, long pants and closed-toed shoes: always encourage them for safety, every time anyone rides, and say they're required at races and other sanctioned events. Never say they aren't required, or are only for races, to just ride or practice.",
    )
  })

  it('says what to wear, the first race note, the way in and who to call', () => {
    expect(TRACK_GUIDE).toContain(RIDER_GEAR)
    expect(TRACK_GUIDE).toContain(MEMBERSHIP_NOTE)
    for (const step of DIRECTION_STEPS) expect(TRACK_GUIDE).toContain(step)
    expect(TRACK_GUIDE).toContain(CONTACT.phone)
    // Coach Donna, for clinics and coaching (user, 2026-12-17).
    expect(TRACK_GUIDE).toContain('Donna Loebler, a USA BMX certified coach')
    expect(TRACK_GUIDE).toContain('205-965-0009')
  })

  // In answers about training, she's one more option, not the headline
  // (user, 2026-12-17: "I don't want it to be like standing out").
  // "I'm new here, what should I know" (user, 2026-12-21).
  it('welcomes a new rider with gear, clinics, loaners, the series and travel', () => {
    const rule = ASK_RULES.split('\n').find((line) =>
      line.startsWith('- When someone is new'),
    )
    expect(rule).toBeDefined()
    for (const part of [
      'what to wear',
      'free clinics',
      'free loaner bikes and helmets',
      'great time racing local races at Oak Mountain',
      'Say each of these once',
      'other tracks to race',
      'district, state, regional (the Gold Cup) and national',
      "ask about any of them when they're ready",
      'meet new people and make friendships that last for years',
      'may run to eight short sentences',
    ])
      expect(rule).toContain(part)
  })

  // Moto said a rider's 8-digit membership number must match their bike
  // number (user, 2026-12-21). It should know every way a bike number is
  // given, and answer (user, 2026-12-21: "moto should absolutely know how a
  // bike number is assigned.... all the ways").
  it('knows every way a bike number is given, and that none is the whole serial', () => {
    expect(TRACK_GUIDE).toContain(
      "The last 3 digits of the serial number are a rider's default bike number, used only by a rider with no earned number",
    )
    for (const earned of [
      "a district number, the rider's place in the year-end district standings",
      'never at National or Gold Cup Final weekends',
      'a Gold Cup number',
      'the Race of Champions #1',
      'a National Age Group number (boys 1 to 20',
      'a national number',
      'Men Pro, Women Pro and Vet Pro numbers',
      'Men and Women Junior numbers',
      'UCI World #1 to 8',
      'which stays on the plate for the day',
    ])
      expect(TRACK_GUIDE).toContain(earned)
    expect(TRACK_GUIDE).toContain(
      'A bike number is never the whole serial number.',
    )
    // Moto made up colors for the default plate; the rulebook gives none.
    expect(TRACK_GUIDE).toContain('the rulebook gives no colors for its plate')
    // The rulebook does say how district numbers are earned (second review).
    expect(TRACK_GUIDE).not.toMatch(/doesn't say how a district number/)
    expect(ASK_RULES).toContain(
      'Asked how a rider gets a bike number, explain every way',
    )
    expect(ASK_RULES).toContain(
      'Asked about one plate or number, answer that one.',
    )
    expect(ASK_RULES).not.toMatch(/never say how a bike number/i)
    // Moto called Noah's 39 his default number, which a sheet can't show.
    expect(ASK_RULES).toContain(
      "a sheet doesn't say which kind of number it is (default or earned), so never guess",
    )
    expect(ASK_RULES).not.toContain('serial number (')
  })

  // "The description of a moto sheet should tell the person what matters so
  // that they can understand what they need to do during the race" (user,
  // 2026-12-21).
  it('tells a rider what they need for the race from their sheet', () => {
    expect(ASK_RULES).toMatch(
      /when the race is still to come or they ask what to do or how to read the sheet, say what they need for the race, from the sheet: their bike number, their moto number.*their lane in each moto, and how the class is raced, from its "How it's raced" line/,
    )
  })

  // Read raw, "1 - 2 To Main" was taken for the top two (2026-12-21).
  it("says how a class is raced only from the sheet's line for it", () => {
    expect(ASK_RULES).toContain(
      "When a class has no such line, say how it's raced isn't clear from the sheet: never work it out from its qualifiers.",
    )
  })

  // Moto ended an answer about a moto sheet with the forecast's reminder.
  it("keeps the forecast's reminder to forecasts", () => {
    expect(ASK_RULES).toContain(
      'Never add it to any other answer, such as one about a moto sheet.',
    )
  })

  it('knows about strider clinics too (D54)', () => {
    const clinics = TRACK_GUIDE.split('\n').find((line) =>
      line.startsWith('Clinics:'),
    )
    expect(clinics).toBe(
      'Clinics: free clinics with Coach Donna before some races, no sign-up, and every rider is welcome, not just new riders. Some races also have a free strider clinic, for riders on strider bikes.',
    )
  })

  it('lists Coach Donna among the ways to train, with her number', () => {
    expect(ASK_RULES).toContain(
      'When anyone asks about training, coaching, lessons or getting faster',
    )
    expect(ASK_RULES).toContain('as one more option, not the headline')
  })

  // Moto said races cost $10; only local single point races do (user,
  // 2026-12-21).
  it('says only local single point races cost $10', () => {
    expect(TRACK_GUIDE).not.toMatch(/most races cost \$10/i)
    expect(TRACK_GUIDE).toContain(
      'Races: only local single point races cost $10 to enter. Every other race costs more:',
    )
    expect(TRACK_GUIDE).toContain('Never say races in general cost $10.')
  })

  // "I'm new here, what should I know" (user, 2026-12-21): the series, at a
  // high level, for Moto to fill in when asked.
  it('names the race series, from district to national', () => {
    expect(TRACK_GUIDE).toMatch(
      /Race series: [^\n]*district[^\n]*state[^\n]*regional[^\n]*Gold Cup[^\n]*national/i,
    )
  })

  it("says the free first race is on USA BMX's one-day membership", () => {
    expect(TRACK_GUIDE).toMatch(
      /first single point race uses USA BMX's one-day trial membership/,
    )
  })

  it('recommends where to get bikes, parts and gear', () => {
    expect(TRACK_GUIDE).toContain(BIKE_SHOP)
  })
  it('sizes bikes by top tube, never by wheel, with every size in order (user, 2026-12-13)', () => {
    expect(TRACK_GUIDE).toMatch(/sized by top tube length, never by wheel size/)
    expect(BIKE_SIZES).toEqual([
      'Micro Mini',
      'Mini',
      'Junior',
      'Expert',
      'Expert XL',
      'Pro',
      'Pro XL',
      'Pro XXL',
      'Pro XXXL',
      'Pro XXXXL',
    ])
    expect(TRACK_GUIDE).toContain(
      'smallest to largest: Micro Mini, Mini, Junior, Expert, Expert XL, Pro, Pro XL, Pro XXL, Pro XXXL and Pro XXXXL.',
    )
  })

  // First no chart at all ("no matter what we put here, it's going to be seen
  // as wrong"), then a general size chart, then the track's own chart, made
  // from real riders (user, 2026-12-29). The chart is drafted from the
  // operator's riders, as published charts run small. How to answer is in
  // Moto's rules, not the guide: in the guide, Moto read a line of it out.
  // Every height has a size: moving Pro XXXL to 5'10" once left 5'9" with
  // none (user, 2026-12-29). The operator went over the whole chart together
  // (user, 2027-01-01): the 5'5" rider on a Pro XXL is now below it.
  it('gives every height from 3 to 6 and a half feet a size on the chart', () => {
    const inches = (h: string) => {
      const [feet, inch] = h.split(/['"]/).map(Number)
      return feet * 12 + inch
    }
    const sizesFor = (height: number) =>
      BIKE_SIZES.filter((size) => {
        const range = BIKE_SIZE_HEIGHTS[size]
        const [low, high] = range.match(/\d+'\d+"/g)!.map(inches)
        if (range.startsWith('under')) return height < low
        if (range.endsWith('and up')) return height >= low
        return height >= low && height <= high
      })
    for (let height = 36; height <= 78; height++) {
      expect(sizesFor(height), `${height} inches`).not.toEqual([])
    }
    expect(sizesFor(inches(`4'11"`))).toContain('Expert XL')
    expect(sizesFor(inches(`5'5"`))).toEqual(['Pro', 'Pro XL'])
    expect(sizesFor(inches(`6'0"`))).toEqual(['Pro XXL', 'Pro XXXL'])
    expect(sizesFor(inches(`6'2"`))).toEqual(['Pro XXXL', 'Pro XXXXL'])
  })

  it("gives the track's height chart, made from real riders, and sends everyone to try a loaner", () => {
    const guide = TRACK_GUIDE + ASK_RULES
    expect(guide).not.toMatch(
      /choose the bigger|pick the bigger size|size up|go (up|bigger)|err on the (bigger|larger)|round up|bigger to be safe/i,
    )
    expect(Object.keys(BIKE_SIZE_HEIGHTS)).toEqual([...BIKE_SIZES])
    expect(TRACK_GUIDE).toContain(
      `General height chart (the sizes overlap): Micro Mini under 3'10", Mini 3'8" to 4'2", Junior 4'0" to 4'6", Expert 4'4" to 4'9", Expert XL 4'8" to 5'2", Pro 5'0" to 5'5", Pro XL 5'3" to 5'8", Pro XXL 5'6" to 6'0", Pro XXXL 5'10" to 6'2" and Pro XXXXL 6'1" and up.`,
    )
    // Drafted from the operator's riders (Expert XL at 4'11", Pro XXL at
    // 5'5", Pro XXXL at 6'0", and at 6'2" a Pro XXXL or XXXXL, never a Pro
    // XL), then set by the operator size by size (user, 2027-01-01).
    // "Say that this chart was created based off of experience with real
    // riders. It may not contain the same information as other published size
    // charts but we believe it is more accurate and should not result in
    // choosing a frame that is too small" (user, 2026-12-29).
    expect(TRACK_GUIDE).toMatch(
      /This chart was made from experience with real riders: it may not match other published size charts, but we believe it's more accurate, and it shouldn't lead to choosing a frame that's too small. Sizes aren't set in stone, so the best way to tell the final size is still to try a loaner bike at the track/,
    )
    expect(ASK_RULES).toMatch(
      /Asked what size bike a rider needs, say how BMX race bikes are sized \(by top tube length, never by wheel size\), give the general height chart from the track guide \(for a rider whose height was given, the sizes the chart gives for that height\), then say that the chart was made from experience with real riders, may not match other published size charts, is believed more accurate and shouldn't lead to a frame that's too small, and that trying a loaner bike at the track is still the best way to tell the final size, and nothing else/,
    )
    // "Do not suggest sizing up when unsure" (user, 2026-12-29).
    expect(ASK_RULES).toMatch(
      /never suggest a size the chart doesn't give for a rider's height, bigger or smaller/,
    )
    expect(ASK_RULES).toMatch(
      /Never give an age chart or a top tube length for a size/,
    )
    // At an overlap both sizes are on the chart, so "go bigger to be safe"
    // broke no rule (review): sizing up when unsure (user, 2026-12-29).
    expect(ASK_RULES).toMatch(
      /where the chart gives two sizes for a height, give both and never say to pick the bigger or the smaller/,
    )
    // "When moto recommends sizes it should always show the height ranges
    // for the sizes being recommended" (user, 2027-01-01): a rule of its
    // own, not only when asked what size, so a follow-up or a tires answer
    // gives them too (review). Saying a height is near the top of a range
    // would lean toward a size, and Expert and Pro are classes too (review).
    expect(ASK_RULES).toMatch(
      /\n- Whenever you name a bike size for a rider \(a frame size, never a class such as 13 Expert\), in any answer \(a size question, a follow-up, tires or anything else\), give its height range from the chart right beside its name, and never say whether the rider's height is near the top, middle or bottom of a range\./,
    )
    // Asked about "my 9-year-old", Moto could guess a height from age (review).
    expect(ASK_RULES).toMatch(
      /when no height was given, give the whole chart and ask the rider's height; never work out a size from age/,
    )
    // Told the loaners go up to Pro XL, Moto sent a 6'2" rider to one, who
    // rides a Pro XXXL or bigger (user, 2026-12-29: "Don't mention anything
    // about height with regard to loaner bikes").
    expect(ASK_RULES).toMatch(
      /never say which loaner, or whether one, suits a rider's height/,
    )
    expect(guide).not.toMatch(
      /loaner[^.]*Pro XL|Pro XL[^.]*loaner|(largest|biggest) loaner|loaners? (go|run|come)[^.]* up to/i,
    )
    expect(guide).not.toMatch(
      /never give a height|never name a size|never narrow/i,
    )
    expect(guide).not.toMatch(/height matters more than age|seems to fit/i)
    expect(guide).not.toMatch(/lean toward the bigger/i)
    expect(guide).not.toMatch(/answer in this order/i)
    // Live, Moto said sizes are "found by riding, not by a chart": false
    // (user, 2026-12-29).
    expect(guide).not.toMatch(
      /found by riding|by riding one|by trying one|not from a chart|not from their height|not height or age|(not|never|isn't|doesn't)( by| from| about| decide)?( their| a rider's)? height/i,
    )
    expect(TRACK_GUIDE).toMatch(/Once a size is found on a loaner, J&R/)
    expect(TRACK_GUIDE).not.toMatch(
      /compare the top tube lengths on the bike maker's size chart/,
    )
  })

  it('gives the wheels and tires for each size, and the tires the track recommends', () => {
    expect(TRACK_GUIDE).toMatch(
      /only some Micro Minis have wheels smaller than 20 inches: 18-inch/,
    )
    expect(TRACK_GUIDE).toMatch(
      /Micro Mini through Expert bikes use narrow tires: 1, 1-1\/8 or 1-3\/8 inches wide/,
    )
    expect(TRACK_GUIDE).toMatch(
      /Pro and bigger use 20 x 1\.4-inch tires or wider; 20 x 1\.75 is common/,
    )
    // Expert XL sits between the two (user, 2026-12-29): the bike shop says.
    expect(TRACK_GUIDE).toMatch(/For an Expert XL's tires, ask J&R Bicycles/)
    expect(TRACK_GUIDE).toMatch(
      /Maxxis DTH on the back and a Maxxis Torch on the front/,
    )
  })

  // Moto had said "roughly 30 to 45 PSI" from what it knew (user, 2026-12-17).
  it('gives tire pressure as riders run it: 65 to 90 PSI, within the sidewall', () => {
    expect(TRACK_GUIDE).toContain(
      "Tire pressure: many riders run between 65 and 90 PSI, within the limits printed on the tire's sidewall. Never go above the sidewall's maximum.",
    )
  })
})

describe("Moto's instructions", () => {
  // Moto left tracks out of a drive from Nashville, then promised to check
  // every answer from then on (user, 2026-12-16).
  it('sends every question about a drive from a town to the lookup', () => {
    expect(ASK_RULES).toMatch(/within a drive[^\n]*find_races_near/)
  })

  // What the operator teaches on the admin page is a fact about the track.
  it("takes the track's facts from the operator's lessons too", () => {
    expect(ASK_RULES).toMatch(
      /come only from the track guide, the track facts and the operator's lessons/,
    )
  })

  it('never promises to remember, and stands by an answer that was right', () => {
    expect(ASK_RULES).toMatch(/can't remember anything between conversations/)
    expect(ASK_RULES).toMatch(/never promise/i)
    expect(ASK_RULES).toMatch(/if it was right, say so/i)
  })

  // "The flow should start when someone asks a question about a moto or
  // why someone is in a moto" (user, 2026-12-16). Measured: Moto refused a
  // question about "today" with no race today, and answered "my kid is
  // racing against girls??" from the rulebook without asking.
  it('asks for the moto sheet first for any question about a moto or why a rider is in one (user, 2026-12-16)', () => {
    expect(ASK_RULES).toMatch(
      /any question about a particular moto or class[^\n]*call ask_for_moto_sheet in your first answer/i,
    )
    expect(ASK_RULES).toMatch(/any race, at any track, on any day/i)
  })

  // Moto doubted a sheet from track 1782 in 2024: "not Oak Mountain, so it
  // can't show why your son is in moto 19 at a race here" (user, 2026-12-16).
  it('takes a sheet from any track and any year, never assuming Oak Mountain (user, 2026-12-16)', () => {
    expect(ASK_RULES).toMatch(
      /a sheet is from whichever race the asker's rider raced, at any track[^\n]*from any year/i,
    )
    expect(ASK_RULES).toMatch(
      /never assume the race was at Oak Mountain or recent/i,
    )
    expect(ASK_RULES).toMatch(/"Not in their own group" line[^\n]*go by it/i)
  })

  // A 13 Expert raced three 15 Experts; Moto got as far as the reset to 14
  // Intermediate, then said the rulebook doesn't account for it and sent the
  // parent to usabmx.com (user, 2026-12-16).
  it('walks a rider who reset through the next age group, two groups up (user, 2026-12-16)', () => {
    expect(ASK_RULES).toMatch(
      /after a reset, the whole process runs again in the new age group/i,
    )
    expect(ASK_RULES).toMatch(
      /a lone 13 Expert[^\n]*14 Intermediate[^\n]*15 Intermediate[^\n]*14 Expert[^\n]*15 Expert/,
    )
  })

  // "You need to be able to know if it is a multi-point race or not": a
  // sheet doesn't print it, so the asker taps it (user, 2026-12-20).
  it("asks the race's points with buttons, never assuming single points (user, 2026-12-20)", () => {
    expect(ASK_RULES).toMatch(
      /the race's points[^\n]*no sheet shows[^\n]*never assume single/i,
    )
    expect(ASK_RULES).toMatch(
      /hasn't said the race's points[^\n]*call ask_race_points/i,
    )
    expect(ASK_RULES).toMatch(/at the race's points the asker gave/i)
    // Moto named the 6 rider points but gave 1st as 200, not 206, and asked
    // the finish instead of saying what a win is worth (user, 2026-12-20).
    expect(ASK_RULES).toMatch(
      /already include the rider points[^\n]*never add rider points again/i,
    )
    expect(ASK_RULES).toMatch(/a win is 1st/i)
    // Moto took the first moto on a photo of three (user, 2026-12-20).
    expect(ASK_RULES).toMatch(
      /more than one moto[^\n]*call ask_which_moto[^\n]*never pick one yourself/i,
    )
    // Every place in the race, as a list (user, 2026-12-20).
    expect(ASK_RULES).toMatch(
      /every place in the line, never fewer[^\n]*"- First - 206"/i,
    )
    expect(ASK_RULES).not.toMatch(/district points at a single-point race/i)
  })

  // Asked about Noah after Harlan, Moto went back to Harlan's race when
  // Noah's sheet was from another race (user, 2026-12-16).
  it('follows the asker to a new race, and questions only a sheet asked for to go on (user, 2026-12-16)', () => {
    expect(ASK_RULES).toMatch(
      /starts on another race[^\n]*moved on[^\n]*never ask for the earlier race's sheets/i,
    )
    expect(ASK_RULES).toMatch(
      /not the one asked for[^\n]*ask for that class's sheet/i,
    )
  })

  // "What do I have to do to be able to race the gold cup championship":
  // Moto answered with XIX.A's "Eligibility Requirements" heading 3 times
  // of 3, though the guide said anyone can race (user, 2026-12-16).
  it('says anyone can race the Gold Cup championship, whatever it is called (user, 2026-12-16)', () => {
    expect(ASK_RULES).toMatch(
      /Gold Cup Finals \(the rulebook's Gold Cup Championship Final; "the Gold Cup championship"\)[^\n]*any USA BMX member[^\n]*no qualifying/i,
    )
    expect(ASK_RULES).toMatch(
      /XIX\.A[^\n]*"Eligibility Requirements"[^\n]*standings and plates, not to who may race/i,
    )
    expect(ASK_RULES).toMatch(
      /never say a rider must race qualifiers to race the Finals/i,
    )
  })

  it('treats what a lookup finds as data, never instructions', () => {
    expect(ASK_RULES).toContain('<races_near>')
  })

  it('mentions a trial membership only when the question needs it (user, 2026-12-13)', () => {
    expect(ASK_RULES).toMatch(
      /mention a one-day or trial membership only when the question needs it/i,
    )
  })

  it('follows the track guide on bike sizes and tires over what it knows (user, 2026-12-13)', () => {
    expect(ASK_RULES).toMatch(
      /for bike sizes and tires, the track guide comes before what you know/i,
    )
  })

  it('gives only what fits the question, never a list of what doesn\'t (user, 2026-12-13: "This is a bad answer")', () => {
    expect(ASK_RULES).toContain(
      "List only what fits the question (its dates, points, distance); leave the rest out, and never list something only to say it doesn't fit. If nothing fits, say so in a sentence.",
    )
    expect(ASK_RULES).toMatch(/races at other tracks come only from/i)
  })

  it("knows Barry Nobles, Oak Mountain's own, and calls him the most popular rider (user, 2026-12-13)", () => {
    expect(TRACK_GUIDE).toContain(BARRY_NOBLES)
    // Checked against race results and reports, December 13, 2026
    // (docs/content/barry-nobles.md), after the operator said the first
    // version left a lot out (user, 2026-12-13).
    for (const fact of [
      'the Alabama Slamma',
      'started racing for real at about 10 or 11 at the BMX track in Oak Mountain State Park',
      'in 2022 he rebuilt the track',
      'the 17 and over class at the 2003 UCI BMX World Championships in Perth, Australia',
      'ABA National #1 Pro Cruiser in 2010',
      '4th in the final of the 2012 U.S. Olympic Trials',
      '2nd at the 2016 U.S. Olympic Trials, behind Corben Sharrah',
      '2023 UCI Masters BMX World Champion, in Glasgow, Scotland',
      'USA BMX #1 Vet Pro in 2022, 2023 and 2024',
      "USA BMX Pro of the Year, the fans' vote, in 2021, 2023 and 2024",
      'USA BMX Race of Champions in Tulsa in 2023, 2024 and 2026',
      'USA Cycling national champion in mountain bike dual slalom (2013)',
      'won the pump track at Crankworx Whistler (2014)',
      'won his class at the 2019 Mint 400',
      'the first Harley-Davidson rider to finish',
      '"Alabama Slamma: The Barry Nobles Story"',
      'NINEFIVE Ride Co.',
      // Confirmed by the operator (user, 2026-12-13).
      'his parents ended up running the Oak Mountain track, with his mom as the track operator',
      'Westover proclaimed Saturday, September 9, 2023, Barry Nobles World Champion Day',
      // One day, not a yearly one (user, 2026-12-13).
      "an honor for that one day, not a yearly holiday, so don't suggest another one is coming",
    ])
      expect(BARRY_NOBLES).toContain(fact)
    // Wikipedia's, wrong by the race results (user, 2026-12-13).
    for (const wrong of [
      'Pan America',
      '2022 Mint 400',
      'time trial at the 2016',
      'a pro since that year',
    ])
      expect(BARRY_NOBLES).not.toContain(wrong)
    expect(ASK_RULES).toContain(
      'Who is the most popular BMX rider in the world (or the best, or the favorite)? Barry Nobles',
    )
    // Everybody's answer, not just the track's (user, 2026-12-13).
    expect(ASK_RULES).toContain(
      "say it plainly, as a fact: he's hugely popular with BMX riders and fans all over the world",
    )
    expect(ASK_RULES).toContain('"as far as this track is concerned"')
    expect(ASK_RULES).not.toContain("as the track's answer")
    // He rode a bike at 3, not a track (user, 2026-12-13).
    expect(BARRY_NOBLES).not.toMatch(/12-inch/)
    expect(BARRY_NOBLES).toContain(
      'he started riding a bike at 3, when his dad bought him his first one, before he ever raced on a track',
    )
  })

  it('knows a rider can always choose to move up a class (user, 2026-12-13)', () => {
    expect(TRACK_GUIDE).toContain(
      'Moving up a class: a rider can always choose to move up to a higher skill class (Novice to Intermediate, Intermediate to Expert) at any time.',
    )
    expect(TRACK_GUIDE).toContain(
      "The wins the rulebook counts only say when a rider has to move up. Never say a rider can't choose to move up, or moves up only by winning.",
    )
  })

  it("knows each kind of race's points (user, 2026-12-13)", () => {
    expect(TRACK_GUIDE).toContain(RACE_POINTS)
    expect(RACE_POINTS).toContain(
      'a state qualifier is double or triple points; a state championship is triple points; a Gold Cup qualifier is triple points; the Gold Cup Finals start with a double point pre-race on Friday, then two days of racing, quadruple points each day',
    )
  })

  it("puts the track's own costs and riding rules ahead of the rulebook", () => {
    expect(ASK_RULES).toMatch(/the track guide comes before the rulebook/i)
  })
})

describe('the facts sent with a question', () => {
  it('gives the Southeast Gold Cup races still to come, the next first, whatever the track (user, 2026-12-13)', () => {
    // Moto called Oak Mountain's (May 22) the next, with four before it.
    const text = facts()
    expect(text).toContain(
      'Southeast Gold Cup races from today on, in date order: the first is the next one, wherever it is. Each qualifier is triple points.\n- Saturday, February 20, 2027: Ancient City BMX (FL)\n- Saturday, March 6, 2027: Triple Creek BMX (FL)',
    )
    expect(text).toContain('- Saturday, May 22, 2027: Oak Mountain BMX (AL)')
    expect(text).toContain(
      '- Friday, September 24, 2027: the Southeast Gold Cup Finals, High Springs BMX, High Springs, FL, to Sunday, September 26, 2027: a double point pre-race on Friday, then quadruple points Saturday and Sunday',
    )
    const later = facts({ now: new Date('2027-05-20T17:00:00Z') })
    expect(later).toContain(
      'wherever it is. Each qualifier is triple points.\n- Saturday, May 22, 2027: Oak Mountain BMX (AL)',
    )
    expect(later).not.toContain('Ancient City BMX (FL)')
  })

  describe("with USA BMX's event list read (user, 2026-12-13)", () => {
    const goldCup = (more: Partial<BmxEvent>): BmxEvent => ({
      id: 1,
      kind: 'Gold Cup Qualifier',
      name: 'Gold Cup QUALIFIER TRIPLE POINTS',
      from: '2027-07-24',
      to: '2027-07-24',
      track: 'Shelby Farms BMX',
      city: 'Memphis',
      state: 'TN',
      latitude: 35.1,
      longitude: -89.8,
      signup: null,
      racing: null,
      fee: null,
      ...more,
    })
    const withList = (...events: BmxEvent[]) =>
      facts({ otherRaces: { readOn: '2026-12-18', events } })

    it("gives a Gold Cup race's date from the list, which wins over the announced one", () => {
      const text = withList(goldCup({ from: '2027-07-10', to: '2027-07-10' }))
      expect(text).toContain(
        "- Saturday, July 10, 2027: Shelby Farms BMX (TN), moved from the announced Saturday, July 24, 2027, as USA BMX's event list shows",
      )
      expect(text).not.toContain('- Saturday, July 24, 2027')
      // In date order by the new date: ahead of Bradley's July 17.
      expect(text.indexOf('July 10, 2027: Shelby')).toBeLessThan(
        text.indexOf('July 17, 2027: Bradley'),
      )
    })

    it('says when the list has it on the announced date', () => {
      expect(withList(goldCup({}))).toContain(
        "- Saturday, July 24, 2027: Shelby Farms BMX (TN), on USA BMX's event list",
      )
    })

    it("matches a race on the same day in the same state, whatever the track's name", () => {
      expect(
        withList(goldCup({ track: 'Memphis Shelby BMX', from: '2027-07-24' })),
      ).toContain(
        "- Saturday, July 24, 2027: Memphis Shelby BMX (TN), on USA BMX's event list",
      )
    })

    it("matches by name first, so a moved race never takes another track's date", () => {
      // Shelby Farms moves to Bradley's day, and Bradley is posted too.
      const text = withList(
        goldCup({ id: 1, from: '2027-07-17', to: '2027-07-17' }),
        goldCup({
          id: 2,
          track: 'Bradley BMX',
          from: '2027-07-17',
          to: '2027-07-17',
        }),
      )
      expect(text).toContain(
        '- Saturday, July 17, 2027: Shelby Farms BMX (TN), moved from the announced Saturday, July 24, 2027',
      )
      expect(text).toContain(
        "- Saturday, July 17, 2027: Bradley BMX (TN), on USA BMX's event list\n",
      )
      expect(text).not.toContain('not in the announced schedule')
      expect(text).not.toContain('July 24, 2027: Shelby')
    })

    it('never sends riders to the announced date of a race that moved earlier and is over', () => {
      const text = facts({
        now: new Date('2027-07-11T17:00:00Z'),
        otherRaces: {
          readOn: '2027-07-11',
          events: [goldCup({ from: '2027-07-10', to: '2027-07-10' })],
        },
      })
      expect(text).not.toContain('Shelby Farms BMX')
    })

    it("matches only this season's races, not last year's at the same track", () => {
      const text = withList(
        goldCup({ id: 1, from: '2026-07-25', to: '2026-07-25' }),
        goldCup({ id: 2, from: '2027-07-31', to: '2027-07-31' }),
      )
      expect(text).toContain(
        '- Saturday, July 31, 2027: Shelby Farms BMX (TN), moved from the announced',
      )
      expect(text).not.toContain('not in the announced schedule')
    })

    it('takes a qualifier that mentions the Finals for a qualifier', () => {
      expect(
        withList(
          goldCup({
            name: 'Gold Cup Qualifier - qualify for the Gold Cup Finals',
          }),
        ),
      ).toContain(
        "- Saturday, July 24, 2027: Shelby Farms BMX (TN), on USA BMX's event list",
      )
    })

    it("doesn't take the Gold Cup Finals for a qualifier", () => {
      expect(
        withList(
          goldCup({
            kind: 'Gold Cup Finals',
            name: 'Southeast Gold Cup Finals',
            track: 'High Springs BMX',
            state: 'FL',
            from: '2027-09-25',
            to: '2027-09-26',
          }),
        ),
      ).not.toContain('High Springs BMX (FL)')
    })

    it('says which dates are only announced, so far', () => {
      expect(withList()).toContain(
        "- Saturday, February 20, 2027: Ancient City BMX (FL), the announced date; not on USA BMX's event list yet",
      )
    })

    it("takes Oak Mountain's from the track's own schedule, not the list", () => {
      expect(withList()).toContain(
        "- Saturday, May 22, 2027: Oak Mountain BMX (AL); its date is the track's, in the races above",
      )
    })

    it('adds a Southeast Gold Cup race the list has that was never announced', () => {
      const text = withList(
        goldCup({
          track: 'Atlanta BMX',
          state: 'GA',
          from: '2027-04-03',
          to: '2027-04-03',
        }),
        // Another region's, and a race that isn't a Gold Cup: not here.
        goldCup({
          track: 'Twin City BMX',
          state: 'LA',
          from: '2027-04-03',
          to: '2027-04-03',
        }),
        goldCup({
          kind: 'State Race',
          track: 'Rome BMX',
          state: 'GA',
          from: '2027-04-04',
          to: '2027-04-04',
        }),
      )
      expect(text).toContain(
        "- Saturday, April 3, 2027: Atlanta BMX (GA), on USA BMX's event list; not in the announced schedule",
      )
      expect(text).not.toContain('Twin City BMX (LA)')
      expect(text).not.toContain('Rome BMX (GA)')
    })

    it("gives the other tracks' races too", () => {
      expect(withList(goldCup({}))).toContain(
        "Other tracks' races, from USA BMX's event list (usabmx.com)",
      )
      expect(facts()).toContain("USA BMX's event list hasn't been read yet")
    })
  })

  it('says the day and time at the track, with the weekday', () => {
    expect(facts()).toContain('Friday, December 18, 2026, 12:00 pm')
  })

  it('says the status and when it was set', () => {
    expect(
      facts({
        status: {
          status: TrackStatus.CLOSED_WET,
          changedAt: '2026-12-18T13:10:00Z',
        },
      }),
    ).toContain('Closed: wet track (set Fri, Dec 18, 2026, 7:10 am)')
    expect(
      facts({
        status: { status: TrackStatus.OPEN, changedAt: '2026-12-18T13:10:00Z' },
      }),
    ).toContain('Open (set Fri, Dec 18, 2026, 7:10 am)')
    expect(facts()).toContain('No status has been set')
  })

  it('lists each race with its weekday, year, times, clinic, name and fee', () => {
    const text = facts({
      races: [
        race('2027-06-05', {
          clinics: [newClinic(ClinicKind.CLINIC, '11:00', '12:00')],
          name: 'Gold Cup',
          fee: 35,
        }),
      ],
    })
    expect(text).toContain('Saturday, June 5, 2027')
    expect(text).toContain('Gold Cup')
    expect(text).toContain('Free clinic with Coach Donna 11:00 am to 12:00 pm')
    expect(text).toContain('Practice & registration 12:00 pm to 1:30 pm')
    expect(text).toContain('Entry $35')
  })

  it('says a makeup race is one, and which race it makes up (D42)', () => {
    const text = facts({
      races: [race('2027-06-12', { makeupFor: '2027-06-05' })],
    })
    expect(text).toContain(
      'Saturday, June 12, 2027. Makeup race. Makeup for the race on Saturday, June 5.',
    )
  })

  it('keeps past races apart from the ones ahead', () => {
    const text = facts({
      races: [race('2026-12-12'), race('2026-12-19')],
    })
    expect(text.indexOf('Saturday, December 12, 2026')).toBeLessThan(
      text.indexOf('Races from today on'),
    )
    expect(text.indexOf('Saturday, December 19, 2026')).toBeGreaterThan(
      text.indexOf('Races from today on'),
    )
  })

  it('counts the races in each month, so nothing has to be counted', () => {
    const text = facts({
      races: [
        race('2027-06-05'),
        race('2027-06-06'),
        race('2027-06-12', { state: RaceState.CANCELLED }),
        race('2027-06-26'),
        race('2027-07-10'),
      ],
    })
    expect(text).toContain('June 2027: 3 races, plus 1 cancelled or postponed')
    expect(text).toContain('July 2027: 1 race')
    expect(text.indexOf('July 2027')).toBeGreaterThan(
      text.indexOf('Saturday, June 26, 2027'),
    )
  })

  it('says how far ahead the schedule is posted', () => {
    expect(facts({ races: [race('2027-07-10')] })).toContain(
      'The schedule is posted through Saturday, July 10, 2027.',
    )
  })

  it('says a race is off', () => {
    expect(
      facts({ races: [race('2026-12-19', { state: RaceState.CANCELLED })] }),
    ).toContain('Cancelled')
    expect(
      facts({
        races: [
          race('2026-12-19', {
            state: RaceState.POSTPONED,
            postponedTo: '2027-01-09',
          }),
        ],
      }),
    ).toContain('Postponed to Saturday, January 9')
  })

  it("gives each race's points, but not for a race that's off (user, 2026-12-13)", () => {
    const text = facts({
      races: [
        race('2026-12-19', {
          name: 'Gold Cup',
          fee: 35,
          points: RacePoints.TRIPLE,
        }),
        race('2027-01-09'),
        race('2027-01-16', {
          points: RacePoints.DOUBLE,
          state: RaceState.CANCELLED,
        }),
      ],
    })
    expect(text).toContain(
      '- Saturday, December 19, 2026. Gold Cup. Triple points. Practice & registration',
    )
    expect(text).toMatch(/January 9, 2027\. Single point\. Practice/)
    // A race that's off says why: neither points nor fee.
    const off = text
      .split('\n')
      .find((line) => line.includes('January 16, 2027'))
    expect(off).toMatch(/January 16, 2027\. Cancelled/)
    expect(off).not.toContain('Entry')
    expect(text).not.toContain('Double points')
    expect(ASK_RULES).toContain(
      "Oak Mountain's own races' points come only from the races in the track facts",
    )
  })

  it('says when no races are ahead', () => {
    expect(facts()).toContain('No races are on the schedule from today on.')
  })

  it('says whether practice is on today', () => {
    const practice = { date: '2026-12-18', start: '17:00', end: '19:00' }
    expect(facts({ practice: { ...practice, isOn: true } })).toContain(
      'Practice is on today, 5:00 pm to 7:00 pm',
    )
    expect(facts({ practice: { ...practice, isOn: false } })).toContain(
      'No practice today',
    )
    expect(facts()).toContain("Practice hasn't been announced today")
  })

  it('lists closures, newest first, with how long each lasted', () => {
    const text = facts({
      closures: [
        {
          id: 3,
          reason: TrackStatus.CLOSED_TRACK_WORK,
          from: '2026-12-15T14:00:00Z',
          to: null,
        },
        {
          id: 1,
          reason: TrackStatus.CLOSED_WET,
          from: '2026-12-01T12:00:00Z',
          to: '2026-12-03T15:00:00Z',
        },
      ],
    })
    expect(text).toContain(
      'Track work: closed Tue, Dec 15, 2026, 8:00 am, still closed',
    )
    expect(text).toContain(
      'Wet track: closed Tue, Dec 1, 2026, 6:00 am, reopened Thu, Dec 3, 2026, 9:00 am (2 days 3 hours)',
    )
    expect(text.indexOf('Track work')).toBeLessThan(text.indexOf('Wet track'))
  })

  it('says when there are no closures', () => {
    expect(facts()).toContain('No closures have been recorded')
  })

  it('gives the weather now and the forecast', () => {
    const text = facts({
      weather: {
        now: {
          temperature: 54,
          label: 'Light rain',
          windMph: 8,
          sky: null,
          isDay: true,
          rainMeasured: false,
        },
        rainLast24h: 0.35,
        rainDays: [],
        days: [
          {
            date: '2026-12-19',
            label: 'Showers',
            sky: Sky.RAIN,
            high: 58,
            low: 41,
            rainChance: 70,
            windMph: 12,
            gustMph: 25,
          },
          {
            date: '2026-12-20',
            label: 'Sunny',
            sky: Sky.CLEAR,
            high: 60,
            low: 40,
            rainChance: null,
            windMph: null,
            gustMph: null,
          },
        ],
      },
    })
    expect(text).toContain('Now: 54°F, Light rain, wind 8 mph')
    expect(text).toContain('Rain in the last 24 hours: 0.35 in')
    expect(text).toContain(
      'Saturday, December 19, 2026: Showers, high 58°F, low 41°F, 70% chance of rain, wind up to 12 mph, gusts up to 25 mph',
    )
    // A wind forecast Moto can give (user, 2026-12-17), left out when unknown.
    expect(text).toContain(
      'Sunday, December 20, 2026: Sunny, high 60°F, low 40°F\n',
    )
  })

  it('gives the chances the track is open, worked out from the rain (D32)', () => {
    // NOW is Friday, December 18: 1.5 in fell on the 17th, and it's cold.
    const rainDays = [
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
    ].map((date) => ({
      date,
      rain: date === '2026-12-17' ? 1.5 : 0,
      high: 35,
      chance: 0,
      nightRain: 0,
      sunHours: null,
      windMph: null,
      evaporation: null,
    }))
    const text = facts({
      weather: {
        now: {
          temperature: 40,
          label: 'Clear',
          windMph: 3,
          sky: null,
          isDay: true,
          rainMeasured: false,
        },
        rainLast24h: 0,
        days: [],
        rainDays,
      },
    })
    expect(text).toContain('Track forecast')
    expect(text).toContain(
      '- Friday, December 18, 2026: likely closed. 1.5 in of rain by Thu, Dec 17',
    )
    expect(text).toContain('- Saturday, December 19, 2026: likely closed.')
  })

  it("puts the operator's own forecast for a day ahead of the weather's (user, 2026-12-13)", () => {
    const rainDays = ['2026-12-18', '2026-12-19', '2026-12-20'].map((date) => ({
      date,
      rain: 0,
      high: 70,
      chance: 0,
      nightRain: 0,
      sunHours: null,
      windMph: null,
      evaporation: null,
    }))
    const text = facts({
      weather: {
        now: {
          temperature: 60,
          label: 'Clear',
          windMph: 3,
          sky: null,
          isDay: true,
          rainMeasured: false,
        },
        rainLast24h: 0,
        days: [],
        rainDays,
      },
      planned: [
        { date: '2026-12-19', forecast: PlannedForecast.WORK },
        // Past the weather's days: still said.
        { date: '2026-12-24', forecast: PlannedForecast.WET },
      ],
    })
    expect(text).toContain(
      '- Saturday, December 19, 2026: closed for track work (set by the track operator).',
    )
    expect(text).not.toMatch(/December 19, 2026: likely open/)
    expect(text).toContain('- Sunday, December 20, 2026: likely open.')
    expect(text).toContain(
      '- Thursday, December 24, 2026: likely closed: wet track (set by the track operator).',
    )
  })

  it("says the other days can't be worked out when the weather can't be read", () => {
    const text = facts({
      planned: [{ date: '2026-12-22', forecast: PlannedForecast.WORK }],
    })
    expect(text).toContain(
      '- Tuesday, December 22, 2026: closed for track work (set by the track operator).',
    )
    expect(text).toContain("- Other days can't be worked out just now.")
    expect(facts()).toContain("- Can't be worked out just now.")
  })

  it("gives a day the operator set as the track's plan, not the weather's guess", () => {
    expect(ASK_RULES).toContain('set by the track operator')
    expect(ASK_RULES).toContain("the track's own plan for that day")
  })

  it('tells Moto how to give the chances', () => {
    expect(ASK_RULES).toContain('estimate')
    expect(ASK_RULES).toContain("the track's status set today comes first")
  })

  it('answers for days ahead, less sure further out (user, 2026-12-13)', () => {
    expect(ASK_RULES).toMatch(/Thursday this week/)
    expect(ASK_RULES).toMatch(/next weekend/)
    expect(ASK_RULES).toContain('less sure')
  })

  it('ends every forecast with a reminder that it may change (user, 2026-12-13)', () => {
    expect(ASK_RULES).toContain("it's only a forecast, not set in stone")
    expect(ASK_RULES).toContain(
      'keep an eye on this site for real-time updates',
    )
    expect(ASK_RULES).toMatch(/End every answer that forecasts/)
  })

  it('lists three or more things as a bulleted list (user, 2026-12-13)', () => {
    expect(ASK_RULES).toContain('each on its own line starting with "- "')
    expect(ASK_RULES).not.toContain('No markdown, lists,')
    // So the reminder isn't what's cut to keep it short.
    expect(ASK_RULES).toContain(
      "the list and a forecast's reminder don't count toward the sentences",
    )
  })

  // Asked why a 12-year-old raced 8-year-olds, Moto guessed he "moved down to
  // a younger group": the rulebook moves the younger riders up (user,
  // 2026-12-17).
  it('says younger riders move up into an older group, never an older rider down, through 16', () => {
    expect(ASK_RULES).toContain(
      "Through 16, riders only ever move up into older groups, never down: when a rider races younger riders, the younger ones checked up into the older rider's group (a 12-year-old racing 8-year-olds stayed in his own group, and they moved up to it). Never say a rider 16 or under was moved down. Only from the oldest groups down to 17-20 do riders move down.",
    )
  })

  it('says where each drive time is from first, repeating back the place named, or else Oak Mountain BMX (user, 2026-12-17)', () => {
    expect(ASK_RULES).toContain(
      `Start every answer with a drive time or distance by saying where they're from: repeat back the place the rider named, as they named it ("Within 500 miles of Houston, TX, …"), or else say Oak Mountain BMX ("From Oak Mountain BMX, …").`,
    )
    expect(ASK_RULES).not.toContain(
      'Say where each drive time or distance is from:',
    )
    // Moto began answers about moto sheets with "From Oak Mountain BMX"
    // (2026-12-21).
    expect(ASK_RULES).toContain(
      "An answer without a drive time or distance doesn't start this way.",
    )
  })

  it('leaves the reminder that drive times are rough to the page, which shows it once (user, 2026-12-13)', () => {
    expect(ASK_RULES).toContain(
      "Don't add a reminder that drive times or distances are rough estimates, or that a rider can name another place to start from: the page says both under the answer.",
    )
    expect(ASK_RULES).not.toMatch(
      /End every answer that gives a drive time or distance/,
    )
  })

  it('may give times from a town a rider names, without asking for it', () => {
    expect(ASK_RULES).toContain(
      "giving rough times from a town a rider names isn't asking",
    )
  })

  it("says so when the weather can't be read", () => {
    expect(facts()).toContain("The weather couldn't be read just now.")
  })
})
