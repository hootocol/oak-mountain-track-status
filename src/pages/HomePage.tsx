import { trackView } from '../../shared/track'
import { trackDate, trackTimeOfDay } from '../../shared/trackTime'
import { Contact } from '../components/Contact'
import { StatusHero } from '../components/StatusHero'
import { UpcomingRaces } from '../components/UpcomingRaces'
import { WeatherPanel } from '../components/WeatherPanel'
import { useNow } from '../useNow'
import { useTrack } from '../useTrack'
import { useWeather } from '../useWeather'

export function HomePage() {
  const { reply, error } = useTrack()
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

  return (
    <>
      <StatusHero
        view={view}
        status={reply?.status ?? null}
        error={error}
        now={now}
      />
      <div className="page">
        <WeatherPanel weather={weather} today={today} />
        <UpcomingRaces races={reply?.races ?? null} today={today} />
        <Contact />
      </div>
    </>
  )
}
