import { runAlerts } from './alerts'
import { serve, type SiteEnv } from './site'

export default {
  fetch: (request, env) => serve(request, env),
  // Every minute: send alerts that are due (D28).
  scheduled: (_controller, env, context) => context.waitUntil(runAlerts(env)),
} satisfies ExportedHandler<SiteEnv>
