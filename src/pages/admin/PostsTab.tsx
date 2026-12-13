import { nextRacePost, statusPost } from '../../../shared/facebook'
import { nextRace, trackView } from '../../../shared/track'
import { addDays, trackTimeOfDay } from '../../../shared/trackTime'
import { FacebookPost } from '../../components/FacebookPost'
import type { AdminTools } from './tools'

/** Posts for the track's Facebook page, about the track now and the next race. */
export function PostsTab({ tools }: { tools: AdminTools }) {
  const { reply, now, today } = tools
  const races = reply.races
  const practice = reply.practice?.date === today ? reply.practice : null
  const status = reply.status?.status ?? null
  const view = trackView(status, races, today, practice, trackTimeOfDay(now))
  // Today's race is in the status post: this one is the race after it.
  const comingRace = nextRace(races, addDays(today, 1))
  return (
    <section className="panel" aria-labelledby="facebook">
      <h2 id="facebook">Posts for Facebook</h2>
      <FacebookPost
        label="Post about the track status"
        copyLabel="Copy the status post"
        text={statusPost(view, window.location.origin)}
      />
      {comingRace && (
        <FacebookPost
          label="Post about the next race"
          copyLabel="Copy the race post"
          text={nextRacePost(comingRace, window.location.origin)}
        />
      )}
    </section>
  )
}
