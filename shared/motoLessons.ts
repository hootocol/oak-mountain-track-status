import { ADMIN_API } from './adminApp'

/**
 * Lessons the operator teaches Moto on the admin page (user, 2026-12-16:
 * "How can I help Moto permanently learn without code changes"): plain
 * words Moto reads before every answer. Only the operator can add them.
 */
export const MOTO_LESSONS_PATH = `${ADMIN_API}/moto-lessons`

/** One lesson, to take it away. */
export const lessonPath = (id: number) => `${MOTO_LESSONS_PATH}/${id}`

/** The longest lesson: a few sentences. */
export const LESSON_MAX = 500

/** The most lessons kept: Moto reads them all with every question. */
export const MOST_LESSONS = 25

/** A lesson as the admin page shows it. */
export interface MotoLesson {
  id: number
  lesson: string
  /** The track's date it was added. */
  addedOn: string
  /** When, UTC to the minute; null for lessons taught before times were kept. */
  addedAt: string | null
}

export interface MotoLessons {
  lessons: MotoLesson[]
}

export const LessonProblem = {
  NOT_WORDS: "That lesson couldn't be read.",
  EMPTY: 'Write what Moto should know.',
  TOO_LONG: `Keep a lesson under ${LESSON_MAX} characters.`,
  TOO_MANY: `Moto has ${MOST_LESSONS} lessons, the most it keeps. Remove one to teach another.`,
  NOT_FOUND: 'That lesson is already gone.',
} as const

/** What's wrong with a lesson, or null. */
export function lessonProblem(lesson: unknown): string | null {
  if (typeof lesson !== 'string') return LessonProblem.NOT_WORDS
  const words = lesson.trim()
  if (words === '') return LessonProblem.EMPTY
  return words.length > LESSON_MAX ? LessonProblem.TOO_LONG : null
}
