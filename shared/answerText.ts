/** Moto marks a list's items with "- " (or "* ") at the start of a line (D31). */
const LIST_ITEM = /^\s*[-*•]\s+/

/** An answer's lines: a sentence as a string, a run of list items as a list. */
export function answerParts(text: string): (string | string[])[] {
  const parts: (string | string[])[] = []
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    const last = parts.at(-1)
    const item = line.replace(LIST_ITEM, '').trim()
    if (!LIST_ITEM.test(line)) parts.push(line.trim())
    else if (Array.isArray(last)) last.push(item)
    else parts.push([item])
  }
  return parts
}

const ENDED = /[.!?:;]$/

/**
 * An answer as it's said aloud: a list's items as sentences, no dashes, and
 * the reminder that drive times are rough said once, at the end.
 */
export function spokenText(text: string): string {
  const said = answerParts(withoutDrivingReminder(text))
    .flat()
    .map((line) => line.replace(/,$/, ''))
    .map((line) => (ENDED.test(line) ? line : `${line}.`))
    .join(' ')
  return mentionsDriving(text) ? `${said} ${DRIVING_REMINDER}` : said
}

/**
 * Words that put a distance or drive time in an answer, "4 hours from
 * Pelham" too, but not "2 hours from now".
 */
const DRIVING =
  /\b(?:miles?|mi|drives?|driving|trip)\b|\b(?:hours?|minutes?)\s+(?:away\b|from\b(?!\s+now\b))/i

/**
 * Whether an answer gives a drive time or distance: those are rough, and the
 * page says so plainly under it (user, 2026-12-13).
 */
export function mentionsDriving(text: string): boolean {
  return DRIVING.test(text)
}

/**
 * What the page says under an answer with a drive time or distance: where
 * they're from, every time, and how to start elsewhere (user, 2026-12-17).
 */
export const DRIVING_REMINDER =
  "Drive times and distances are from Oak Mountain BMX unless you said where you're starting. To start somewhere else, name it in your question. They're rough estimates, so double-check them with a map app before you go."

/** A sentence that's only the reminder that drive times are rough. */
const isDrivingReminder = (sentence: string) =>
  /\brough\b/i.test(sentence) &&
  /\b(?:estimates?|check)/i.test(sentence) &&
  /\b(?:drive|driving|distances?)\b/i.test(sentence)

/**
 * An answer without Moto's own reminder that drive times are rough: the page
 * shows it once, in its box under the answer (user, 2026-12-13). A line that
 * was only the reminder goes; other lines are kept as they were.
 */
export function withoutDrivingReminder(text: string): string {
  const kept: string[] = []
  for (const line of text.split('\n')) {
    const sentences = line.split(/(?<=[.!?])\s+/)
    const said = sentences.filter((s) => !isDrivingReminder(s))
    if (said.length === sentences.length) kept.push(line)
    else if (said.length > 0) kept.push(said.join(' '))
  }
  return kept.join('\n')
}
