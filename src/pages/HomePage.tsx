import { hasClinics } from '../../shared/clinics'
import { holidayAt } from '../../shared/holidays'
import { isRaceOn, trackView } from '../../shared/track'
import { trackDate, trackTimeOfDay } from '../../shared/trackTime'
import { Contact } from '../components/Contact'
import { FeedbackAsk } from '../components/Feedback'
import { HolidayScene } from '../components/HolidayScene'
import { CantReach } from '../components/CantReach'
import { NewRiders } from '../components/NewRiders'
import { Scene } from '../components/Scene'
import { SkyCorner } from '../components/SkyCorner'
import { StatusHero } from '../components/StatusHero'
import { TrackOutlook } from '../components/TrackOutlook'
import { VolunteerStar } from '../components/VolunteerStar'
import { heroLook } from '../look'
import { PracticeNote, UpcomingRaces } from '../components/UpcomingRaces'
import { WeatherPanel } from '../components/WeatherPanel'
import { Path } from '../navigation'
import { useNow } from '../useNow'
import { useTrack } from '../useTrack'
import { useWeather } from '../useWeather'
import { operatorSaidAt, wetNotice } from '../../shared/wetNotice'

export function HomePage() {
  // A phone that loses signal still has the last status it saw today.
  const { reply, error, checkedAt, retry } = useTrack({ remember: true })
  const weather = useWeather()
  const now = useNow()
  const today = trackDate(now)
  const view =
    reply &&
    trackView(
      reply.status?.status ?? null,
      reply.races,
      today,
      reply.practice,
      trackTimeOfDay(now),
    )
  const { tone, rider } = heroLook(view)
  // Rain measured since the operator last said how the track is: a status
  // set or "Leave it as it is today" (user, 2027-01-02).
  const wet =
    reply && view && typeof weather === 'object'
      ? wetNotice(
          weather,
          today,
          view,
          operatorSaidAt(reply.status ?? null, reply.fineAt ?? null),
        )
      : null
  const races = reply?.races ?? null
  const holiday = holidayAt(now)

  return (
    <>
      <div className={`top top--${tone}`}>
        <StatusHero
          view={view}
          status={reply?.status ?? null}
          error={error}
          now={now}
          checkedAt={reply ? checkedAt : null}
          beside={<VolunteerStar />}
          wet={wet}
        />
        {/* After the status, so it's read first; drawn behind it all the same.
            On a holiday, the holiday's picture takes the weather picture's place
            (user, 2026-12-14); the weather is still right there down the page. */}
        {holiday ? (
          <HolidayScene look={holiday} />
        ) : (
          <SkyCorner weather={weather} />
        )}
        <CantReach
          error={error}
          checkedAt={reply ? checkedAt : null}
          now={now}
          onRetry={retry}
        />
        <TrackOutlook
          weather={weather}
          today={today}
          planned={reply?.planned ?? []}
        />
        <Scene rider={rider} />
        <UpcomingRaces races={races} today={today} />
      </div>
      <div className="home">
        {races?.some((race) => hasClinics(race) && isRaceOn(race)) && (
          <NewRiders />
        )}
        <WeatherPanel weather={weather} today={today} />
        <div>
          <PracticeNote />
          <FeedbackAsk today={today} page={Path.HOME} />
          <Contact />
        </div>
      </div>
    </>
  )
}
