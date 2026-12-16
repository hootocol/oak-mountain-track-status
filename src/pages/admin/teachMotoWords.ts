import { LessonProblem } from '../../../shared/motoLessons'
import { plural } from './tools'

/** Up to about 40 characters, cut at a word, with "…" when cut. */
function firstWords(lesson: string) {
  if (lesson.length <= 40) return lesson
  const cut = lesson.slice(0, 40)
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[,;:]$/, '')}…`
}

/** The Teach Moto box's words (user, 2026-12-16). */
export const TeachMotoWords = {
  TITLE: 'Teach Moto',
  count: (lessons: number) =>
    lessons === 0 ? 'Nothing taught yet' : plural(lessons, 'lesson'),
  INTRO:
    'Moto reads these before every answer. Write each one plainly, as you would tell a new volunteer.',
  LABEL: 'Something Moto should always know or do',
  HINT: 'Say the gate, not the starting gate.',
  TEACH: 'Teach',
  TAUGHT: 'Moto will use that from the next question.',
  SEARCH: 'Search lessons',
  NO_MATCH: 'No lessons have those words.',
  /** Each X, named by its lesson's first words (review, 2026-12-16). */
  remove: (lesson: string) => `Remove “${firstWords(lesson)}”`,
  REMOVED: 'Moto has forgotten that.',
  BACK: 'Moto knows that again.',
  NONE: 'Nothing taught yet.',
  FULL: LessonProblem.TOO_MANY,
  LOADING: 'Loading…',
  FAILED: "Couldn't load Moto's lessons.",
} as const
