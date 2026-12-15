import { isRaceOn, trackView } from '../../shared/track'
import { trackDate, trackTimeOfDay } from '../../shared/trackTime'
import { Contact } from '../components/Contact'
import { FeedbackAsk } from '../components/Feedback'
import { CantReach } from '../components/CantReach'
import { NewRiders } from '../components/NewRiders'
import { Scene } from '../components/Scene'
import { SkyCorner } from '../components/SkyCorner'
import { StatusHero } from '../components/StatusHero'
import { TrackOutlook } from '../components/TrackOutlook'
import { heroLook } from '../look'
import { PracticeNote, UpcomingRaces } from '../components/UpcomingRaces'
import { WeatherPanel } from '../components/WeatherPanel'
import { Path } from '../navigation'
import { useNow } from '../useNow'
import { useTrack } from '../useTrack'
import { useWeather } from '../useWeather'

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
  const races = reply?.races ?? null

  return (
    <>
      <div className={`top top--${tone}`}>
        <StatusHero
          view={view}
          status={reply?.status ?? null}
          error={error}
          now={now}
        />
        {/* After the status, so it's read first; drawn behind it all the same. */}
        <SkyCorner weather={weather} />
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
        {races?.some((race) => race.clinic && isRaceOn(race)) && <NewRiders />}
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
