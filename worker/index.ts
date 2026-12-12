import { handle, type Env } from './api'

export default {
  fetch: (request, env) => handle(request, env),
} satisfies ExportedHandler<Env>
