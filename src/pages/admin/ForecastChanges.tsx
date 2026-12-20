import { useEffect, useId, useState, type ReactNode } from 'react'
import {
  CHANGE_LOOK_MS,
  CHANGE_STALL_MS,
  ChangeDecision,
  ChangeStage,
  ReviewProblem,
  STAGES_IN_ORDER,
  changeItems,
  isFinished,
  isMoving,
  type ForecastChange,
} from '../../../shared/forecastReview'
import { formatInstant } from '../../../shared/trackTime'
import { api, messageOf } from '../../api'
import { ChangeWords, STAGE_WORDS } from './reviewWords'

/** How many times longer the page waits while nothing is moving. */
export const SLOWER = 12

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
  /** Counts the decisions made, so the page looks again at once. */
  const [decisions, setDecisions] = useState(0)
  const decide: Decider = async (number, decision) => {
    const { stage } = await api.decideForecastChange(number, decision)
    setChanges((now) =>
      now.map((change) =>
        change.number === number ? { ...change, stage } : change,
      ),
    )
    setDecisions((count) => count + 1)
  }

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
        // Stuck for hours: looked at as seldom as one waiting.
        const stuckSince = Date.now() - CHANGE_STALL_MS
        const moving = ({ stage, updatedAt }: ForecastChange) =>
          isMoving(stage) && Date.parse(updatedAt) > stuckSince
        wait =
          !listed || changes.some(moving)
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
  }, [sent, lookEvery, decisions])

  if (changes.length === 0 && !problem) return null
  return (
    <section className="changes" aria-labelledby={headingId}>
      <h3 id={headingId}>{ChangeWords.TITLE}</h3>
      <ol className="changes__list">
        {changes.map((change) => (
          <li key={change.number} className="change">
            <a
              className="change__name"
              href={change.url}
              target="_blank"
              rel="noreferrer"
            >
              {nameOf(change)}
            </a>
            <p className="change__when">
              {ChangeWords.SENT_AT} {formatInstant(change.openedAt)}
            </p>
            {asked(change).length > 1 && (
              <div className="change__asked">
                <p className="change__note">{ChangeWords.ASKED}</p>
                <ul className="change__summary">
                  {asked(change).map((item, index) => (
                    <li key={index}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            <Stages change={change} decide={decide} />
          </li>
        ))}
      </ol>
      <p role="status" className="changes__said">
        {problem}
      </p>
    </section>
  )
}

/** The changes a change was asked for, a line each; none in older ones. */
const asked = ({ instruction }: ForecastChange) =>
  instruction ? changeItems(instruction) : []

/**
 * A change by what it changes (user, 2026-12-14: "make the link text more
 * valuable"): its first change, and how many more; by its number when it
 * was sent before changes were listed.
 */
function nameOf(change: ForecastChange) {
  const [first, ...more] = asked(change)
  if (first === undefined) return ChangeWords.NUMBERED(change.number)
  return more.length > 0 ? `${first}${ChangeWords.MORE(more.length)}` : first
}

/** A change's stages in order: those done, the one it's at, those ahead. */
function Stages({
  change,
  decide,
}: {
  change: ForecastChange
  decide: Decider
}) {
  const { stage } = change
  if (stage === ChangeStage.STOPPED)
    return (
      <>
        {change.summary && <Summary text={change.summary} />}
        <p className="change__note change__note--stopped">
          <a href={change.url} target="_blank" rel="noreferrer">
            {ChangeWords.STOPPED}
          </a>
        </p>
      </>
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
        <Decide change={change} decide={decide} />
      )}
      {stage === ChangeStage.DONE && (
        <p className="change__note">{ChangeWords.DONE}</p>
      )}
    </>
  )
}

type Decider = (number: number, decision: ChangeDecision) => Promise<void>

/**
 * A change waiting on the operator: what it does, and their decision, made
 * here instead of on GitHub (user, 2026-12-14).
 */
function Decide({
  change,
  decide,
}: {
  change: ForecastChange
  decide: Decider
}) {
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState('')
  const act = async (decision: ChangeDecision) => {
    setBusy(true)
    setRefused('')
    try {
      await decide(change.number, decision)
    } catch (error) {
      setRefused(messageOf(error))
      setBusy(false)
    }
  }
  return (
    <div className="change__decide">
      <p className="change__note">
        {change.summary ? ChangeWords.READY : ChangeWords.NO_SUMMARY}
      </p>
      {change.summary && <Summary text={change.summary} />}
      <p className="change__code">
        <a href={change.pullUrl} target="_blank" rel="noreferrer">
          {ChangeWords.SEE_CHANGE}
        </a>
      </p>
      <div className="change__buttons">
        <button
          type="button"
          className="button button--dark"
          disabled={busy}
          onClick={() => void act(ChangeDecision.APPROVE)}
        >
          {ChangeWords.APPROVE}
        </button>
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={() => void act(ChangeDecision.TURN_DOWN)}
        >
          {ChangeWords.TURN_DOWN}
        </button>
      </div>
      <p role="status" className="change__help">
        {busy ? ChangeWords.DECIDING : refused || ChangeWords.DECIDE_HELP}
      </p>
    </div>
  )
}

/** Claude Code's summary: its paragraphs and points, with its bold. */
function Summary({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  let points: string[] = []
  const endPoints = () => {
    if (points.length === 0) return
    blocks.push(
      <ul key={blocks.length}>
        {points.map((point, index) => (
          <li key={index}>{bolded(point)}</li>
        ))}
      </ul>,
    )
    points = []
  }
  for (const line of text.split('\n').map((each) => each.trim())) {
    if (line.startsWith('- ')) {
      points.push(line.slice(2))
      continue
    }
    endPoints()
    if (line) blocks.push(<p key={blocks.length}>{bolded(line)}</p>)
  }
  endPoints()
  return <div className="change__summary">{blocks}</div>
}

/** Text with its `**bold**` parts in bold. */
const bolded = (text: string) =>
  text
    .split('**')
    .map((part, index) =>
      index % 2 === 1 ? <strong key={index}>{part}</strong> : part,
    )
