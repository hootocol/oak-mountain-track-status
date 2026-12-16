import { LessonProblem } from '../../../shared/motoLessons'

/** The Teach Moto box's words (user, 2026-12-16). */
export const TeachMotoWords = {
  TITLE: 'Teach Moto',
  INTRO:
    'Moto reads these before every answer. Write each one plainly, as you would tell a new volunteer.',
  LABEL: 'Something Moto should always know or do',
  HINT: 'Say the gate, not the starting gate.',
  TEACH: 'Teach Moto',
  TAUGHT: 'Moto will use that from the next question.',
  REMOVE: 'Remove',
  REMOVED: 'Moto has forgotten that.',
  NONE: 'Nothing taught yet.',
  FULL: LessonProblem.TOO_MANY,
  LOADING: 'Loading…',
  FAILED: "Couldn't load Moto's lessons.",
} as const
