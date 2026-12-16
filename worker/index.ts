import { runAlerts } from './alerts'
import { forecast, weatherReply } from './routes/forecast'
import { rememberMeasured } from './measuredRain'
import { rememberForecast } from './rainMemory'
import { reason } from './routes/http'
import { forgetOldQuestions } from './questions'
import { forgetOldFeedback } from './feedback'
import { runTrackDays } from './trackDays'
import { EVERY_MINUTE_CRON } from './schedules'
import {
  POINTS_DAY_CRON,
  POINTS_READ_CRON,
  runPointsReads,
} from './riderPoints'
import { EVENT_READ_CRON, runEventReads } from './usaBmx'
import { runTrackListRead } from './usaBmxTracks'
import { serve, type SiteEnv } from './site'

export default {
  fetch: (request, env) => serve(request, env),
  // Every minute: the weather check when it's due (D32), then alerts that
  // are due (D28), so a weather alert goes out in the same run; and Moto's
  // questions past 30 days are deleted. Other tracks' races are read on their
  // own schedule (EVENT_READ_CRON).
  scheduled: (controller, env, context) => {
    if (controller.cron === EVENT_READ_CRON)
      // Its own schedule: other tracks' races, from USA BMX's event list,
      // and the week's read of its track list.
      // Also the nightly clean-up of year-old feedback, which has room
      // here that the every-minute run doesn't.
      context.waitUntil(
        Promise.all([
          runEventReads(env, { now: () => new Date() }).catch(
            (error: unknown) =>
              console.error("USA BMX's event list wasn't read:", reason(error)),
          ),
          // USA BMX's track list, once a week.
          runTrackListRead(env, { now: () => new Date() }).catch(
            (error: unknown) =>
              console.error("USA BMX's track list wasn't read:", reason(error)),
          ),
          forgetOldFeedback(env, new Date()).catch((error: unknown) =>
            console.error("Old feedback wasn't deleted:", reason(error)),
          ),
        ]),
      )
    else if (
      controller.cron === POINTS_READ_CRON ||
      controller.cron === POINTS_DAY_CRON
    )
      // Its own schedule: riders' points, from USA BMX's standings (D44).
      context.waitUntil(
        runPointsReads(env, { now: () => new Date() }).catch((error: unknown) =>
          console.error("USA BMX's standings weren't read:", reason(error)),
        ),
      )
    else if (controller.cron === EVERY_MINUTE_CRON)
      context.waitUntil(
        Promise.all([
          // The newest forecast run kept first, so the check reads it too.
          rememberForecast(env, new Date(), weatherReply)
            .catch((error: unknown) =>
              console.error("The forecast run wasn't kept:", reason(error)),
            )
            .then(() => runTrackDays(env, { weather: () => forecast(env) }))
            .catch((error: unknown) =>
              console.error('Weather check failed:', reason(error)),
            )
            .then(() => runAlerts(env)),
          forgetOldQuestions(env, new Date()).catch((error: unknown) =>
            console.error("Old questions weren't deleted:", reason(error)),
          ),
          // Not waited on by the check: a slow Weather Service mustn't hold
          // up the status or alerts, and its rain is read next minute.
          rememberMeasured(env, new Date()).catch((error: unknown) =>
            console.error("Measured rain wasn't kept:", reason(error)),
          ),
        ]),
      )
    // A schedule this doesn't know runs nothing, so alerts never go twice.
    else console.error('Unknown schedule:', controller.cron)
  },
} satisfies ExportedHandler<SiteEnv>
