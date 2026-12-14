import { ADMIN_API } from './adminApp'
import type { Happened } from './forecastAccuracy'
import { OUTLOOK_WORDS, type OutlookKind } from './outlook'
import { CHANCE_WORDS, inches, type OpenChance } from './trackDrying'
import { formatShortDate } from './trackTime'

/**
 * Improving the Track forecast (user, 2026-12-14): the operator leaves a
 * note on a day ("rain enough to close, but the sun's out and it's fine"),
 * and Claude reads the days, the notes and the rules and suggests changes.
 * Nothing changes on its own: a change the operator agrees goes to GitHub as
 * an issue, Claude Code makes it in `trackDrying.ts` (the rules' one home)
 * and asks for the operator's approval before it goes live.
 */

/** Today's note, or (POST) a day's. */
export const DAY_NOTE_PATH = `${ADMIN_API}/day-note`
/** A turn of the conversation about changing the rules. */
export const FORECAST_REVIEW_PATH = `${ADMIN_API}/forecast-review`
/** A change agreed, sent to GitHub for Claude Code to make. */
export const FORECAST_CHANGE_PATH = `${ADMIN_API}/forecast-change`
/** The operator's decision on a change waiting for it (user, 2026-12-14). */
export const FORECAST_DECISION_PATH = `${FORECAST_CHANGE_PATH}/decision`
/**
 * The label on a change's issue: it starts Claude Code's workflow
 * (`.github/workflows/forecast-change.yml` names it too).
 */
export const CHANGE_LABEL = 'forecast-change'

/**
 * Where a change is (user, 2026-12-14), set by the workflows as a `stage:`
 * label on its issue (`.github/workflows/*forecast-change.yml` name them
 * too): planning, developing, testing, the operator's approval of the pull
 * request, deploying and done, or stopped (not made, failed or turned down).
 */
export const ChangeStage = {
  PLANNING: 'planning',
  DEVELOPING: 'developing',
  TESTING: 'testing',
  APPROVING: 'approving',
  DEPLOYING: 'deploying',
  DONE: 'done',
  STOPPED: 'stopped',
} as const
export type ChangeStage = (typeof ChangeStage)[keyof typeof ChangeStage]
export const STAGE_LABEL = 'stage:'
/** The stages in order, as the page shows them; a change can stop at any. */
export const STAGES_IN_ORDER: readonly ChangeStage[] = [
  ChangeStage.PLANNING,
  ChangeStage.DEVELOPING,
  ChangeStage.TESTING,
  ChangeStage.APPROVING,
  ChangeStage.DEPLOYING,
  ChangeStage.DONE,
]
const STAGES = new Set<string>(Object.values(ChangeStage))

/** A change's stage from its issue's labels: planning until one is set. */
export function stageOf(labels: readonly string[]): ChangeStage {
  for (const label of labels) {
    const stage = label.startsWith(STAGE_LABEL)
      ? label.slice(STAGE_LABEL.length)
      : null
    if (stage !== null && STAGES.has(stage)) return stage as ChangeStage
  }
  return ChangeStage.PLANNING
}

/** Whether a change has gone as far as it will. */
export const isFinished = (stage: ChangeStage) =>
  stage === ChangeStage.DONE || stage === ChangeStage.STOPPED

/** Whether GitHub is at work on a change, not waiting on the operator. */
export const isMoving = (stage: ChangeStage) =>
  !isFinished(stage) && stage !== ChangeStage.APPROVING

/** A change sent to GitHub, as the page follows it. */
export interface ForecastChange {
  number: number
  title: string
  /** Its issue: the conversation, and why it stopped if it did. */
  url: string
  /** Its pull request, to approve. */
  pullUrl: string
  stage: ChangeStage
  openedAt: string
  /** When its issue last changed: a stage set, a comment left. */
  updatedAt: string
  /** The change the operator asked for, in their words; null in older ones. */
  instruction: string | null
  /**
   * What Claude Code said it changed, or why the change stopped, left on the
   * issue by the workflow; read only while the change waits on the operator
   * or once it's stopped, else null.
   */
  summary: string | null
}

/** The changes the page shows: the newest. */
/**
 * The operator's decision on a change waiting for it, made on the admin page
 * instead of GitHub (user, 2026-12-14).
 */
export const ChangeDecision = {
  APPROVE: 'approve',
  TURN_DOWN: 'turn-down',
} as const
export type ChangeDecision =
  (typeof ChangeDecision)[keyof typeof ChangeDecision]
export const isChangeDecision = (value: unknown): value is ChangeDecision =>
  Object.values(ChangeDecision).includes(value as ChangeDecision)

/**
 * The label that has GitHub act on a decision, and the stage the change
 * moves to at once (.github/workflows/decide-forecast-change.yml).
 */
export const DECISION_LABEL: Record<ChangeDecision, string> = {
  [ChangeDecision.APPROVE]: 'approved',
  [ChangeDecision.TURN_DOWN]: 'turned-down',
}
export const DECISION_STAGE: Record<ChangeDecision, ChangeStage> = {
  [ChangeDecision.APPROVE]: ChangeStage.DEPLOYING,
  [ChangeDecision.TURN_DOWN]: ChangeStage.STOPPED,
}

/**
 * Starts the comment the workflow leaves on a change's issue with what
 * Claude Code said it changed (.github/workflows/forecast-change.yml).
 */
export const SUMMARY_MARK = '<!-- forecast-change-summary -->'

/**
 * A change GitHub hasn't moved on in this long is stuck (a run that never
 * started, a deploy cancelled in the queue): the page looks at it as seldom
 * as at one waiting on the operator (review, 2026-12-14).
 */
export const CHANGE_STALL_MS = 2 * 60 * 60 * 1000

export const CHANGES_SHOWN = 5
/** How often the page looks again while a change is going. */
export const CHANGE_LOOK_MS = 5000

/** The longest note, and the longest reply to Claude. */
export const NOTE_MAX = 1000
export const REPLY_MAX = NOTE_MAX
/** The longest of Claude's turns kept in the conversation; longer is cut. */
export const REVIEWER_MAX = 4000
/** Days back the review reads, today included. */
export const REVIEW_DAYS = 90
/** The longest conversation, in turns. */
export const REVIEW_TURNS = 20
/**
 * The most a conversation can be sent as, with Claude's last answer when a
 * change is agreed: half its turns Claude's and half replies, each at its
 * longest and each character written out as JSON at most twice (an escaped
 * quote), with room for the rest of the JSON.
 */
export const REVIEW_BODY_MAX =
  (REVIEW_TURNS + 1) * (REVIEWER_MAX + REPLY_MAX) + 4096

/**
 * Where each of Claude's answers puts the running list of changes to make,
 * written out whole each time, one per line (user, 2026-12-14: "a running
 * view of the changes that would be made"), and the line it gives when
 * there are none.
 */
export const CHANGES_HEADING = '## Changes to make'
export const NO_CHANGES = 'None yet.'

export const ReviewRole = {
  /** Claude, suggesting changes. */
  REVIEWER: 'reviewer',
  OPERATOR: 'operator',
} as const
export type ReviewRole = (typeof ReviewRole)[keyof typeof ReviewRole]

export interface ReviewTurn {
  role: ReviewRole
  text: string
}

export interface DayNote {
  date: string
  note: string | null
}

export const ReviewProblem = {
  NOT_A_NOTE: "That note couldn't be read.",
  NOTE_TOO_LONG: `Keep a note under ${NOTE_MAX} characters.`,
  BAD_DATE: `Only a day in the last ${REVIEW_DAYS} can have a note.`,
  BAD_TURNS: "That conversation couldn't be read. Start it again.",
  TOO_LONG: 'That conversation is long. Start a new one.',
  NOT_SET_UP: "Suggestions aren't set up.",
  FAILED: "Couldn't get suggestions. Try again.",
  NOT_FILED: "Couldn't send the change to GitHub. Try again.",
  NOT_FOLLOWED: "Couldn't check the changes on GitHub. Trying again shortly.",
  BAD_DECISION: 'Approve or turn down one change.',
  NOT_WAITING: "That change isn't waiting for you any more.",
  NOT_DECIDED: "Couldn't tell GitHub. Try again.",
  NO_CHANGES:
    'There are no changes to deploy yet. Tell Claude what you want changed.',
  LIST_TOO_LONG:
    'Claude listed more changes than fit. Ask it to shorten the list, or deploy some and start again.',
} as const

/** Why a note can't be kept, or null; an empty note takes it away. */
export function noteProblem(note: unknown): string | null {
  if (typeof note !== 'string') return ReviewProblem.NOT_A_NOTE
  return note.trim().length > NOTE_MAX ? ReviewProblem.NOTE_TOO_LONG : null
}

const TURN_LIMIT: Record<ReviewRole, number> = {
  [ReviewRole.REVIEWER]: REVIEWER_MAX,
  [ReviewRole.OPERATOR]: REPLY_MAX,
}

const PARAGRAPH = '\n\n'
const CUT = `${PARAGRAPH}(Cut short: ask for the rest.)`

/** `text` cut to `most` at its last paragraph that fits, and said so. */
function cut(text: string, most: number): string {
  if (text.length <= most) return text
  const room = text.slice(0, most - CUT.length)
  const end = room.lastIndexOf(PARAGRAPH)
  return `${end > 0 ? room.slice(0, end) : room}${CUT}`
}

/** The list of changes as it ends an answer, empty said as empty. */
const changesPart = (changes: string | null) =>
  `${PARAGRAPH}${CHANGES_HEADING}${PARAGRAPH}${changes ?? `- ${NO_CHANGES}`}`

/** The heading line, however Claude writes it: `#`s, its case, a colon. */
const HEADING_LINE = new RegExp(
  `^\\s*#{1,6}\\s*${CHANGES_HEADING.replace(/^#+\s*/, '')}\\s*:?\\s*$`,
  'i',
)
/** A list item: after a dash, star, bullet or number. */
const ITEM_LINE = /^\s*(?:[-*•]|\d+[.)])\s+(.*\S)\s*$/
/** Ways of saying the list is empty, once its marks are taken away. */
const EMPTY_SAID = new Set(
  [NO_CHANGES, 'Nothing yet.', 'None.', 'No changes yet.', 'No changes.'].map(
    (said) => said.toLowerCase().replace(/\.$/, ''),
  ),
)
const isEmptySaid = (item: string) =>
  EMPTY_SAID.has(
    item.replace(/[*_]/g, '').trim().toLowerCase().replace(/\.$/, ''),
  )

/**
 * Claude's answer, apart from its running list of changes (the items under
 * the last heading line; other lines after it stay in the answer), as a
 * line each starting "- ". `listed` says whether there was a list at all;
 * `changes` is null when there wasn't, or it was empty.
 */
export function splitAnswer(text: string): {
  answer: string
  changes: string | null
  listed: boolean
} {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const at = lines.findLastIndex((line) => HEADING_LINE.test(line))
  if (at < 0) return { answer: text.trim(), changes: null, listed: false }
  const items: string[] = []
  const rest: string[] = []
  for (const line of lines.slice(at + 1)) {
    const item = ITEM_LINE.exec(line)?.[1]
    if (item !== undefined) items.push(item)
    else if (line.trim() !== '') rest.push(line)
  }
  const changes = items.filter((item) => !isEmptySaid(item))
  return {
    answer: [lines.slice(0, at).join('\n').trim(), rest.join('\n')]
      .filter((part) => part !== '')
      .join(PARAGRAPH),
    changes:
      changes.length > 0 ? changes.map((item) => `- ${item}`).join('\n') : null,
    listed: true,
  }
}

/** The changes, one item each, as `splitAnswer` gives them. */
export const changeItems = (changes: string): string[] =>
  changes
    .split('\n')
    .map((line) => ITEM_LINE.exec(line)?.[1] ?? line.trim())
    .filter((item) => item !== '')

/**
 * The changes to make, as Claude's latest list gives them: an answer without
 * a list leaves the last one standing. Null when there are none.
 */
export function changesIn(turns: readonly ReviewTurn[]): string | null {
  for (const turn of [...turns].reverse()) {
    if (turn.role !== ReviewRole.REVIEWER) continue
    const { listed, changes } = splitAnswer(turn.text)
    if (listed) return changes
  }
  return null
}

/**
 * Claude's turn, kept to REVIEWER_MAX so the conversation can go on: the
 * answer cut at its last paragraph that fits, and said so, its list of
 * changes kept whole, as `splitAnswer` reads it. Null when the list alone
 * doesn't fit: a list cut short would deploy less than it says.
 */
export function reviewerText(text: string): string | null {
  if (text.length <= REVIEWER_MAX) return text
  const { answer, changes, listed } = splitAnswer(text)
  if (!listed) return cut(text, REVIEWER_MAX)
  const tail = changesPart(changes)
  if (tail.length + CUT.length > REVIEWER_MAX) return null
  return `${cut(answer, REVIEWER_MAX - tail.length)}${tail}`
}

/** The role each turn has: the reviewer opens, then they take turns. */
const roleAt = (index: number): ReviewRole =>
  index % 2 === 0 ? ReviewRole.REVIEWER : ReviewRole.OPERATOR

/**
 * Why a conversation can't go on, or null: empty to start it, else turns
 * taken in order, ending on the operator.
 */
export function turnsProblem(turns: unknown): string | null {
  return conversationProblem(turns, true)
}

/**
 * Why a change can't be sent, or null: turns taken in order, ending on
 * Claude's answer, with a list of changes to make.
 */
export function changeProblem(turns: unknown): string | null {
  return (
    conversationProblem(turns, false) ??
    (changesIn(turns as ReviewTurn[]) === null
      ? ReviewProblem.NO_CHANGES
      : null)
  )
}

/** Turns taken in order, ending on the operator or on Claude, not too many. */
function conversationProblem(
  turns: unknown,
  endsOnOperator: boolean,
): string | null {
  const ending = endsOnOperator ? 0 : 1
  if (!Array.isArray(turns) || turns.length % 2 !== ending)
    return ReviewProblem.BAD_TURNS
  if (turns.length > REVIEW_TURNS + ending) return ReviewProblem.TOO_LONG
  const fine = turns.every(
    (turn: unknown, index) =>
      typeof turn === 'object' &&
      turn !== null &&
      'role' in turn &&
      'text' in turn &&
      turn.role === roleAt(index) &&
      typeof turn.text === 'string' &&
      turn.text.trim() !== '' &&
      turn.text.length <= TURN_LIMIT[roleAt(index)],
  )
  return fine ? null : ReviewProblem.BAD_TURNS
}

/** Who's who in a change's issue. */
const ISSUE_WHO: Record<ReviewRole, string> = {
  [ReviewRole.REVIEWER]: 'Claude',
  [ReviewRole.OPERATOR]: 'Operator',
}

const INSTRUCTION_HEADING = "## The operator's changes"
const BACKGROUND_HEADING = '## The conversation, for background'

/**
 * Changes decided, written up as a GitHub issue for Claude Code: the list of
 * changes the operator deployed, as they saw it, which decides what's made,
 * even against Claude's advice (user, 2026-12-14: "The AI should not be able
 * to override my decision"), then the conversation behind it. Anyone can
 * read it: the repo is public. Call it only once changeProblem passes.
 */
export function changeIssue(
  turns: ReviewTurn[],
  today: string,
): { title: string; body: string; labels: string[] } {
  const instruction = changesIn(turns) ?? NO_CHANGES
  const said = turns.map(
    (turn) => `### ${ISSUE_WHO[turn.role]}${PARAGRAPH}${turn.text}`,
  )
  return {
    title: `Forecast change agreed ${formatShortDate(today)}`,
    labels: [CHANGE_LABEL],
    body: [
      "The track's operator decided changes to the Track forecast's rules on the admin page (Improve the forecast). Make the operator's changes, as listed: they decide, even where Claude advised against them. The conversation is only background.",
      INSTRUCTION_HEADING,
      instruction,
      BACKGROUND_HEADING,
      ...said,
    ].join(PARAGRAPH),
  }
}

/** The operator's changes, as listed in their issue; null in older ones. */
export function instructionIn(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const body = raw.replace(/\r\n?/g, '\n')
  const start = body.indexOf(`${INSTRUCTION_HEADING}${PARAGRAPH}`)
  if (start < 0) return null
  const from = start + INSTRUCTION_HEADING.length + PARAGRAPH.length
  const end = body.indexOf(`${PARAGRAPH}${BACKGROUND_HEADING}`, from)
  return body.slice(from, end < 0 ? undefined : end).trim() || null
}

/** One day the review reads: its weather, its forecasts and what happened. */
export interface ReviewDay {
  date: string
  rainIn: number | null
  nightRainIn: number | null
  highF: number | null
  /** Hours of sunshine and the top wind in mph (user, 2026-12-14). */
  sunHours: number | null
  windMph: number | null
  /** The 6 AM estimate from the weather, and why. */
  morning: OpenChance | null
  why: string | null
  /** What riders saw the day before. */
  dayBefore: OutlookKind | null
  happened: Happened | null
  note: string | null
}

const NOT_KNOWN = 'not known'
const NONE = 'none'

function dayLine(day: ReviewDay, today: string): string {
  const rain =
    day.rainIn === null
      ? `rain ${NOT_KNOWN}`
      : `rain ${inches(day.rainIn)}${day.nightRainIn === null ? '' : ` (${inches(day.nightRainIn)} overnight)`}`
  const high =
    day.highF === null ? `high ${NOT_KNOWN}` : `high ${Math.round(day.highF)}°F`
  const sun =
    day.sunHours === null
      ? `sun ${NOT_KNOWN}`
      : `${day.sunHours} hour${day.sunHours === 1 ? '' : 's'} of sun`
  const wind =
    day.windMph === null
      ? `wind ${NOT_KNOWN}`
      : `wind up to ${Math.round(day.windMph)} mph`
  const morning = day.morning
    ? `${CHANCE_WORDS[day.morning]}${day.why ? ` (${day.why})` : ''}`
    : NONE
  const parts = [
    `${formatShortDate(day.date)}${day.date === today ? ' (today, so far)' : ''}: ${rain}, ${high}, ${sun}, ${wind}`,
    `6 AM estimate: ${morning}`,
    `the day before: ${day.dayBefore ? OUTLOOK_WORDS[day.dayBefore].toLowerCase() : NONE}`,
    `what happened: ${day.happened ?? NOT_KNOWN}`,
  ]
  if (day.note) parts.push(`operator's note: "${day.note}"`)
  return parts.join('; ')
}

/** The days, oldest first, a line each, as the review reads them. */
export function reviewDaysText(
  days: readonly ReviewDay[],
  today: string,
): string {
  return days.map((day) => dayLine(day, today)).join('\n')
}
