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

/** An answer as it's said aloud: a list's items as sentences, no dashes. */
export function spokenText(text: string): string {
  return answerParts(text)
    .flat()
    .map((line) => line.replace(/,$/, ''))
    .map((line) => (ENDED.test(line) ? line : `${line}.`))
    .join(' ')
}

/** Words that put a distance or drive time in an answer. */
const DRIVING = /\b(?:miles?|mi|drives?|driving|trip)\b|\bhours?\s+away\b/i

/**
 * Whether an answer gives a drive time or distance: those are rough, and the
 * page says so plainly under it (user, 2026-12-13).
 */
export function mentionsDriving(text: string): boolean {
  return DRIVING.test(text)
}
