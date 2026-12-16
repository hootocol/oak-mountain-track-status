import { describe, expect, it } from 'vitest'
import {
  LESSON_MAX,
  LessonProblem,
  lessonPath,
  lessonProblem,
  MOTO_LESSONS_PATH,
} from './motoLessons'

describe('a lesson for Moto (user, 2026-12-16)', () => {
  it('takes plain words, trimmed, up to the most', () => {
    expect(lessonProblem('  Oak Mountain is 3 hours from Nashville.  ')).toBe(
      null,
    )
    expect(lessonProblem('x'.repeat(LESSON_MAX))).toBe(null)
  })

  it('refuses nothing, too much, or something not words', () => {
    expect(lessonProblem('   ')).toBe(LessonProblem.EMPTY)
    expect(lessonProblem('x'.repeat(LESSON_MAX + 1))).toBe(
      LessonProblem.TOO_LONG,
    )
    expect(lessonProblem(7)).toBe(LessonProblem.NOT_WORDS)
    expect(lessonProblem(undefined)).toBe(LessonProblem.NOT_WORDS)
  })

  it('is kept under the admin API, each with its own address', () => {
    expect(MOTO_LESSONS_PATH).toBe('/admin/api/moto-lessons')
    expect(lessonPath(12)).toBe('/admin/api/moto-lessons/12')
  })
})
