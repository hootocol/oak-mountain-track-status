import { useEffect, useId, useState } from 'react'
import {
  CHANGE_LOOK_MS,
  ChangeStage,
  ReviewProblem,
  STAGES_IN_ORDER,
  isFinished,
  isMoving,
  type ForecastChange,
} from '../../../shared/forecastReview'
import { formatInstant } from '../../../shared/trackTime'
import { api, messageOf } from '../../api'
import { ChangeWords, STAGE_WORDS } from './reviewWords'

/** How many times longer the page waits while nothing is moving. */
const SLOWER = 12

/**
 * The changes sent to GitHub, each at its stage, kept live (user,
 * 2026-12-14): while GitHub is at work on one, the page looks again every
 * few seconds; while one waits on the operator, or GitHub can't be read,
 * every minute or so; while the page is hidden, at most once more, then
 * at once when it's shown. `sent` is the change just sent, looked for until listed.
 */
export function ForecastChanges({
  sent,
  lookEvery = CHANGE_LOOK_MS,
}: {
  sent: string | null
  lookEvery?: number
}) {
  const headingId = useId()
  const [changes, setChanges] = useState<ForecastChange[]>([])
  const [problem, setProblem] = useState('')

  useEffect(() => {
    let gone = false
    let looking = false
    /** Whether to look again: false once every change has finished. */
    let following = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const look = async () => {
      clearTimeout(timer)
      looking = true
      let wait: number | null
      try {
        const { changes } = await api.forecastChanges()
        if (gone) return
        setChanges(changes)
        setProblem('')
        const listed = sent === null || changes.some(({ url }) => url === sent)
        wait =
          !listed || changes.some(({ stage }) => isMoving(stage))
            ? lookEvery
            : changes.some(({ stage }) => !isFinished(stage))
              ? lookEvery * SLOWER
              : null
      } catch (error) {
        if (gone) return
        const said = messageOf(error)
        // Not set up: nothing to follow, and nothing to say.
        const notSetUp = said === ReviewProblem.NOT_SET_UP
        setProblem(notSetUp ? '' : said)
        wait = notSetUp ? null : lookEvery * SLOWER
      } finally {
        looking = false
      }
      following = wait !== null
      // Hidden: looks again when shown instead.
      if (wait !== null && !document.hidden)
        timer = setTimeout(() => void look(), wait)
    }
    const shown = () => {
      if (!document.hidden && following && !looking) void look()
    }
    document.addEventListener('visibilitychange', shown)
    void look()
    return () => {
      gone = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', shown)
    }
  }, [sent, lookEvery])

  if (changes.length === 0 && !problem) return null
  return (
    <section className="changes" aria-labelledby={headingId}>
      <h3 id={headingId}>{ChangeWords.TITLE}</h3>
      <ol className="changes__list">
        {changes.map((change) => (
          <li key={change.number} className="change">
            <a href={change.url} target="_blank" rel="noreferrer">
              {change.title}
            </a>{' '}
            <span className="change__when">
              {formatInstant(change.openedAt)}
            </span>
            <Stages change={change} />
          </li>
        ))}
      </ol>
      <p role="status" className="changes__said">
        {problem}
      </p>
    </section>
  )
}

/** A change's stages in order: those done, the one it's at, those ahead. */
function Stages({ change }: { change: ForecastChange }) {
  const { stage } = change
  if (stage === ChangeStage.STOPPED)
    return (
      <p className="change__note change__note--stopped">
        <a href={change.url} target="_blank" rel="noreferrer">
          {ChangeWords.STOPPED}
        </a>
      </p>
    )
  const at = STAGES_IN_ORDER.indexOf(stage)
  return (
    <>
      <ol className="stages">
        {STAGES_IN_ORDER.map((each, index) => {
          const state =
            index < at || stage === ChangeStage.DONE
              ? 'done'
              : index === at
                ? 'now'
                : 'ahead'
          return (
            <li
              key={each}
              className={`stage stage--${state}`}
              aria-current={state === 'now' ? 'step' : undefined}
            >
              {STAGE_WORDS[each]}
              {state === 'done' && each !== ChangeStage.DONE && (
                <span className="sr-only">{ChangeWords.STAGE_DONE}</span>
              )}
            </li>
          )
        })}
      </ol>
      {stage === ChangeStage.APPROVING && (
        <p className="change__note">
          <a
            className="button button--dark"
            href={change.pullUrl}
            target="_blank"
            rel="noreferrer"
          >
            {ChangeWords.APPROVE}
          </a>
        </p>
      )}
      {stage === ChangeStage.DONE && (
        <p className="change__note">{ChangeWords.DONE}</p>
      )}
    </>
  )
}
