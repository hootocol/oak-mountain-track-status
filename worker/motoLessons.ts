import { noteError } from './siteErrors'
import { adminRoute } from '../shared/apiPaths'
import { Method } from '../shared/http'
import {
  LessonProblem,
  MOST_LESSONS,
  MOTO_LESSONS_PATH,
  lessonProblem,
  type MotoLesson,
  type MotoLessons,
} from '../shared/motoLessons'
import { trackDate, utcMinute } from '../shared/trackTime'
import type { Env } from './api'
import { Problem, allow, body, reply } from './routes/http'

const LESSONS_ROUTE = adminRoute(MOTO_LESSONS_PATH)
const LESSON_ROUTE = new RegExp(`^${LESSONS_ROUTE}/(\\d+)$`)

/** Every lesson, newest first, for the admin page. */
async function allLessons(env: Env): Promise<MotoLessons> {
  const { results } = await env.DB.prepare(
    'SELECT id, lesson, added_on AS addedOn, added_at AS addedAt FROM moto_lesson ORDER BY id DESC',
  ).all<MotoLesson>()
  return { lessons: results }
}

/**
 * The lessons the operator taught Moto (user, 2026-12-16), oldest first;
 * none when they can't be read, so Moto still answers.
 */
export async function lessonsForMoto(env: Env): Promise<string[]> {
  try {
    const { results } = await env.DB.prepare(
      'SELECT lesson FROM moto_lesson ORDER BY id',
    ).all<{ lesson: string }>()
    return results.map(({ lesson }) => lesson)
  } catch (error) {
    await noteError(env, "Moto's lessons weren't read:", error)
    return []
  }
}

/** The operator's lessons for Moto; null for any other admin route. */
export async function lessonsAdmin(
  request: Request,
  env: Env,
  now: Date,
  route: string,
): Promise<Response | null> {
  if (route === LESSONS_ROUTE) {
    allow(request, Method.GET, Method.POST)
    if (request.method === Method.GET) return reply(await allLessons(env))
    const { lesson } = await body(request)
    const problem = lessonProblem(lesson)
    if (problem) throw new Problem(400, problem)
    // Added only while there's room, in one statement.
    const added = await env.DB.prepare(
      `INSERT INTO moto_lesson (lesson, added_on, added_at)
       SELECT ?, ?, ? WHERE (SELECT COUNT(*) FROM moto_lesson) < ?`,
    )
      .bind(String(lesson).trim(), trackDate(now), utcMinute(now), MOST_LESSONS)
      .run()
    if (added.meta.changes === 0) throw new Problem(409, LessonProblem.TOO_MANY)
    return reply(await allLessons(env))
  }
  const one = LESSON_ROUTE.exec(route)
  if (one) {
    allow(request, Method.DELETE)
    const gone = await env.DB.prepare('DELETE FROM moto_lesson WHERE id = ?')
      .bind(Number(one[1]))
      .run()
    if (gone.meta.changes === 0) throw new Problem(404, LessonProblem.NOT_FOUND)
    return reply(await allLessons(env))
  }
  return null
}
