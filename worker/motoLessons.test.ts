import { beforeEach, describe, expect, it } from 'vitest'
import {
  LESSON_MAX,
  LessonProblem,
  MOST_LESSONS,
  MOTO_LESSONS_PATH,
  lessonPath,
  type MotoLessons,
} from '../shared/motoLessons'
import { handle, type Env } from './api'
import { lessonsForMoto } from './motoLessons'
import { fakeD1 } from './testing/fakeD1'

const SITE = 'http://localhost:5173'
const NOW = new Date('2026-12-16T18:00:00Z')

let env: Env
beforeEach(() => {
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
})

const call = (path: string, init: RequestInit = {}) =>
  handle(
    new Request(SITE + path, {
      ...init,
      headers: { 'Content-Type': 'application/json', Origin: SITE },
    }),
    env,
    { now: () => NOW, weather: async () => null },
  )
const teach = (lesson: unknown) =>
  call(MOTO_LESSONS_PATH, { method: 'POST', body: JSON.stringify({ lesson }) })
const lessons = async (response: Response) =>
  ((await response.json()) as MotoLessons).lessons
const errorOf = async (response: Response) =>
  ((await response.json()) as { error: string }).error

describe('teaching Moto on the admin page (user, 2026-12-16)', () => {
  it('keeps a lesson, trimmed, with when it was added, newest first', async () => {
    await teach('  Oak Mountain is about 3 hours from Nashville. ')
    const response = await teach('Say "gate" not "start gate".')
    expect(await lessons(response)).toEqual([
      {
        id: 2,
        lesson: 'Say "gate" not "start gate".',
        addedOn: '2026-12-16',
        addedAt: '2026-12-16T18:00Z',
      },
      {
        id: 1,
        lesson: 'Oak Mountain is about 3 hours from Nashville.',
        addedOn: '2026-12-16',
        addedAt: '2026-12-16T18:00Z',
      },
    ])
    expect(await lessons(await call(MOTO_LESSONS_PATH))).toHaveLength(2)
  })

  it('takes a lesson away', async () => {
    await teach('One.')
    await teach('Two.')
    const response = await call(lessonPath(1), { method: 'DELETE' })
    expect((await lessons(response)).map(({ lesson }) => lesson)).toEqual([
      'Two.',
    ])
    const again = await call(lessonPath(1), { method: 'DELETE' })
    expect(again.status).toBe(404)
    expect(await errorOf(again)).toBe(LessonProblem.NOT_FOUND)
  })

  it('refuses a lesson that is empty or too long', async () => {
    for (const [wrong, problem] of [
      [' ', LessonProblem.EMPTY],
      ['x'.repeat(LESSON_MAX + 1), LessonProblem.TOO_LONG],
      [3, LessonProblem.NOT_WORDS],
    ] as const) {
      const response = await teach(wrong)
      expect(response.status).toBe(400)
      expect(await errorOf(response)).toBe(problem)
    }
    expect(await lessons(await call(MOTO_LESSONS_PATH))).toEqual([])
  })

  it('keeps no more than the most', async () => {
    for (let n = 0; n < MOST_LESSONS; n++) await teach(`Lesson ${n}.`)
    const response = await teach('One too many.')
    expect(response.status).toBe(409)
    expect(await errorOf(response)).toBe(LessonProblem.TOO_MANY)
    expect(await lessons(await call(MOTO_LESSONS_PATH))).toHaveLength(
      MOST_LESSONS,
    )
  })

  it('is for the admin only', async () => {
    env.DEV_ADMIN_EMAIL = undefined
    expect((await teach('Sneaky.')).status).toBe(403)
    expect((await call(MOTO_LESSONS_PATH)).status).toBe(403)
    expect((await call(lessonPath(1), { method: 'DELETE' })).status).toBe(403)
  })

  it('gives Moto the lessons, oldest first, and none when the database fails', async () => {
    await teach('First.')
    await teach('Second.')
    expect(await lessonsForMoto(env)).toEqual(['First.', 'Second.'])
    const broken = {
      ...env,
      DB: {
        prepare: () => {
          throw new Error('D1 is down')
        },
      } as unknown as D1Database,
    }
    expect(await lessonsForMoto(broken)).toEqual([])
  })
})
