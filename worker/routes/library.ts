import { adminRoute } from '../../shared/apiPaths'
import { Header, Method } from '../../shared/http'
import {
  FILE_NAME_HEADER,
  MEDIA_PATH,
  MediaProblem,
  descriptionProblem,
  uploadProblem,
} from '../../shared/media'
import type { Env } from '../api'
import {
  addMedia,
  describeMedia,
  fileNameOf,
  mediaFile,
  mediaLibrary,
  removeMedia,
} from '../media'
import { ApiProblem, Problem, allow, body, reply } from './http'

/** The photo library's admin route (D39). */
const MEDIA_ROUTE = adminRoute(MEDIA_PATH)
/** One file in the library, and the file itself. */
const MEDIA_ITEM_ROUTE = new RegExp(`^${MEDIA_ROUTE}/([0-9]+)$`)
const MEDIA_FILE_ROUTE = new RegExp(`^${MEDIA_ROUTE}/([0-9]+)/file$`)

/** Whether an admin route is the photo library's. */
export const isLibraryRoute = (route: string) =>
  route === MEDIA_ROUTE || route.startsWith(`${MEDIA_ROUTE}/`)

/** Adding a file: it comes as itself, not as JSON. */
export const isUpload = (request: Request, route: string) =>
  route === MEDIA_ROUTE && request.method === Method.POST

/** The photo library (D39): list, add, describe, show and delete. */
export async function libraryAdmin(
  request: Request,
  env: Env,
  email: string,
  now: Date,
  route: string,
): Promise<Response> {
  const bucket = env.MEDIA
  if (!bucket) throw new Problem(503, MediaProblem.OFF)
  if (route === MEDIA_ROUTE) {
    if (request.method === Method.GET) return reply(await mediaLibrary(env))
    allow(request, Method.POST)
    const contentType = request.headers.get(Header.CONTENT_TYPE) ?? ''
    const bytes = Number(request.headers.get(Header.CONTENT_LENGTH) ?? 0)
    const problem = uploadProblem(contentType, bytes)
    if (problem === MediaProblem.TYPE) throw new Problem(415, problem)
    if (problem === MediaProblem.EMPTY || !request.body) {
      throw new Problem(400, MediaProblem.EMPTY)
    }
    if (problem) throw new Problem(413, problem)
    const item = await addMedia(env, bucket, {
      now,
      email,
      contentType,
      bytes,
      body: request.body,
      fileName: fileNameOf(request.headers.get(FILE_NAME_HEADER)),
    })
    if (item === MediaProblem.FULL) throw new Problem(413, item)
    return reply({ item })
  }
  const file = MEDIA_FILE_ROUTE.exec(route)
  if (file) {
    allow(request, Method.GET)
    const response = await mediaFile(env, bucket, Number(file[1]), request)
    if (response === null) throw new Problem(404, MediaProblem.NOT_FOUND)
    return response
  }
  const one = MEDIA_ITEM_ROUTE.exec(route)
  if (!one) throw new Problem(404, ApiProblem.NOT_FOUND)
  const id = Number(one[1])
  if (request.method === Method.DELETE) {
    if (!(await removeMedia(env, bucket, id))) {
      throw new Problem(404, MediaProblem.NOT_FOUND)
    }
    return reply({ removed: id })
  }
  allow(request, Method.POST)
  const { description } = await body(request)
  const problem = descriptionProblem(description)
  if (problem) throw new Problem(400, problem)
  const item = await describeMedia(env, id, String(description))
  if (item === null) throw new Problem(404, MediaProblem.NOT_FOUND)
  return reply({ item })
}
