import { runAlerts } from './alerts'
import { handle, type Env } from './api'

export default {
  fetch: (request, env) => handle(request, env),
  // Every minute: send alerts that are due (D28).
  scheduled: (_controller, env, context) => context.waitUntil(runAlerts(env)),
} satisfies ExportedHandler<Env>
