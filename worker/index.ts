import { runAlerts } from './alerts'
import { forecast } from './api'
import { runTrackDays } from './trackDays'
import { serve, type SiteEnv } from './site'

export default {
  fetch: (request, env) => serve(request, env),
  // Every minute: the weather check when it's due (D32), then alerts that
  // are due (D28), so a weather alert goes out in the same run.
  scheduled: (_controller, env, context) =>
    context.waitUntil(
      runTrackDays(env, { weather: forecast })
        .catch((error: unknown) =>
          console.error('Weather check failed:', (error as Error).message),
        )
        .then(() => runAlerts(env)),
    ),
} satisfies ExportedHandler<SiteEnv>
