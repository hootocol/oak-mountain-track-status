import { runAlerts } from './alerts'
import { forecast } from './api'
import { forgetOldQuestions } from './questions'
import { runTrackDays } from './trackDays'
import { serve, type SiteEnv } from './site'

export default {
  fetch: (request, env) => serve(request, env),
  // Every minute: the weather check when it's due (D32), then alerts that
  // are due (D28), so a weather alert goes out in the same run; and Moto's
  // questions past 30 days are deleted.
  scheduled: (_controller, env, context) =>
    context.waitUntil(
      Promise.all([
        runTrackDays(env, { weather: forecast })
          .catch((error: unknown) =>
            console.error('Weather check failed:', (error as Error).message),
          )
          .then(() => runAlerts(env)),
        forgetOldQuestions(env, new Date()).catch((error: unknown) =>
          console.error(
            "Old questions weren't deleted:",
            (error as Error).message,
          ),
        ),
      ]),
    ),
} satisfies ExportedHandler<SiteEnv>
