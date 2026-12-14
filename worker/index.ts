import { runAlerts } from './alerts'
import { forecast, weatherReply } from './routes/forecast'
import { rememberForecast } from './rainMemory'
import { forgetOldQuestions } from './questions'
import { forgetOldFeedback } from './feedback'
import { runTrackDays } from './trackDays'
import { EVERY_MINUTE_CRON } from './schedules'
import { EVENT_READ_CRON, runEventReads } from './usaBmx'
import { serve, type SiteEnv } from './site'

export default {
  fetch: (request, env) => serve(request, env),
  // Every minute: the weather check when it's due (D32), then alerts that
  // are due (D28), so a weather alert goes out in the same run; and Moto's
  // questions past 30 days are deleted. Other tracks' races are read on their
  // own schedule (EVENT_READ_CRON).
  scheduled: (controller, env, context) => {
    if (controller.cron === EVENT_READ_CRON)
      // Its own schedule: other tracks' races, from USA BMX's event list.
      // Also the nightly clean-up of year-old feedback, which has room
      // here that the every-minute run doesn't.
      context.waitUntil(
        Promise.all([
          runEventReads(env, { now: () => new Date() }).catch(
            (error: unknown) =>
              console.error(
                "USA BMX's event list wasn't read:",
                (error as Error).message,
              ),
          ),
          forgetOldFeedback(env, new Date()).catch((error: unknown) =>
            console.error(
              "Old feedback wasn't deleted:",
              (error as Error).message,
            ),
          ),
        ]),
      )
    else if (controller.cron === EVERY_MINUTE_CRON)
      context.waitUntil(
        Promise.all([
          // The newest forecast run kept first, so the check reads it too.
          rememberForecast(env, new Date(), weatherReply)
            .catch((error: unknown) =>
              console.error(
                "The forecast run wasn't kept:",
                (error as Error).message,
              ),
            )
            .then(() => runTrackDays(env, { weather: () => forecast(env) }))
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
      )
    // A schedule this doesn't know runs nothing, so alerts never go twice.
    else console.error('Unknown schedule:', controller.cron)
  },
} satisfies ExportedHandler<SiteEnv>
