import { runAlerts } from './alerts'
import { blinkClient } from './blink'
import { runFenceWatch } from './fence'
import { runCameraReads } from './cameras'
import { forecast, weatherReply } from './routes/forecast'
import { rememberMeasured } from './measuredRain'
import { keepWeatherService } from './weatherService'
import { rememberForecast } from './rainMemory'
import { forgetOldErrors, noteError } from './siteErrors'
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
              noteError(env, "USA BMX's event list wasn't read:", error),
          ),
          // USA BMX's track list, once a week.
          runTrackListRead(env, { now: () => new Date() }).catch(
            (error: unknown) =>
              noteError(env, "USA BMX's track list wasn't read:", error),
          ),
          forgetOldErrors(env, new Date()).catch((error: unknown) =>
            noteError(env, "Old errors weren't deleted:", error),
          ),
          forgetOldFeedback(env, new Date()).catch((error: unknown) =>
            noteError(env, "Old feedback wasn't deleted:", error),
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
          noteError(env, "USA BMX's standings weren't read:", error),
        ),
      )
    else if (controller.cron === EVERY_MINUTE_CRON) {
      const sendAlerts = () =>
        runAlerts(env).catch((error: unknown) =>
          noteError(env, "Alerts weren't sent:", error),
        )
      // The newest forecast run kept first, so the check reads it too.
      const checked = rememberForecast(env, new Date(), weatherReply)
        .catch((error: unknown) =>
          noteError(env, "The forecast run wasn't kept:", error),
        )
        // By the minute this run was due, so a late run still makes its
        // quarter-hour look at the rain.
        .then(() =>
          runTrackDays(env, {
            now: () => new Date(controller.scheduledTime),
            weather: () => forecast(env),
          }),
        )
        .catch((error: unknown) =>
          noteError(env, 'Weather check failed:', error),
        )
        .then(sendAlerts)
      // Once an hour: the track cameras' newest photos (D45); every 5
      // minutes, cameras with a 3-hour-old photo are asked for a new
      // one (D48). By the minute this run was due, so a late run still reads.
      const watched = runCameraReads(env, {
        blink: blinkClient(),
        now: new Date(controller.scheduledTime),
      })
        .catch((error: unknown) =>
          noteError(env, "The track cameras weren't read:", error),
        )
        // Fence alerts (D47): while on, Blink's newest clips each
        // minute. After the camera read, so the two never renew the
        // Blink sign-in at once.
        .then(() =>
          runFenceWatch(env, {
            blink: blinkClient(),
            now: new Date(controller.scheduledTime),
          }),
        )
        .catch((error: unknown) =>
          noteError(env, "The fence cameras weren't read:", error),
        )
      context.waitUntil(
        Promise.all([
          // Alerts again once the cameras are read, so a fence alert goes
          // this minute, not the next (user, 2026-12-19). Never while the
          // first send runs, so one alert can't go twice; and the first
          // never waits on Blink, so a slow camera can't hold up a status.
          Promise.all([checked, watched]).then(sendAlerts),
          forgetOldQuestions(env, new Date()).catch((error: unknown) =>
            noteError(env, "Old questions weren't deleted:", error),
          ),
          // Not waited on by the check: a slow Weather Service mustn't hold
          // up the status or alerts, and its rain is read next minute.
          rememberMeasured(env, new Date()).catch((error: unknown) =>
            noteError(env, "Measured rain wasn't kept:", error),
          ),
          keepWeatherService(env, new Date()).catch((error: unknown) =>
            noteError(
              env,
              "The Weather Service's forecast wasn't kept:",
              error,
            ),
          ),
        ]),
      )
    }
    // A schedule this doesn't know runs nothing, so alerts never go twice.
    else
      context.waitUntil(
        noteError(env, 'Unknown schedule:', new Error(controller.cron)),
      )
  },
} satisfies ExportedHandler<SiteEnv>
