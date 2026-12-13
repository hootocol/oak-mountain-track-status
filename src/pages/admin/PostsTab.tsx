import { nextRacePost, statusPost } from '../../../shared/facebook'
import { trackView } from '../../../shared/track'
import { trackTimeOfDay } from '../../../shared/trackTime'
import { FacebookPost } from '../../components/FacebookPost'
import type { AdminTools } from './tools'

/** Posts for the track's Facebook page, about the track now and the next race. */
export function PostsTab({ tools }: { tools: AdminTools }) {
  const { reply, now, today } = tools
  const races = reply.races
  const practice = reply.practice?.date === today ? reply.practice : null
  const status = reply.status?.status ?? null
  const view = trackView(status, races, today, practice, trackTimeOfDay(now))
  const nextRace = races.find((r) => r.date > today)
  return (
    <section className="panel" aria-labelledby="facebook">
      <h2 id="facebook">Posts for Facebook</h2>
      <FacebookPost
        label="Post about the track status"
        copyLabel="Copy the status post"
        text={statusPost(view, window.location.origin)}
      />
      {nextRace && (
        <FacebookPost
          label="Post about the next race"
          copyLabel="Copy the race post"
          text={nextRacePost(nextRace, window.location.origin)}
        />
      )}
    </section>
  )
}
