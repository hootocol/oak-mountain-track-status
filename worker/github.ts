import {
  CHANGES_SHOWN,
  CHANGE_LABEL,
  ChangeStage,
  DECISION_LABEL,
  DECISION_STAGE,
  STAGE_LABEL,
  SUMMARY_MARK,
  instructionIn,
  stageOf,
  type ChangeDecision,
  type ForecastChange,
} from '../shared/forecastReview'
import { ContentType, Header, Method, bearer } from '../shared/http'
import { SITE_USER_AGENT } from '../shared/place'

/** The site's repo on GitHub: public. */
export const GITHUB_REPO = 'hootocol/oak-mountain-track-status'
/**
 * The branch a change's pull request comes from, by its issue's number
 * (`.github/workflows/forecast-change.yml` names it too).
 */
export const changeBranch = (issue: number) => `${CHANGE_LABEL}/issue-${issue}`

export interface Issue {
  title: string
  body: string
  labels: string[]
}

/**
 * The repo's issues, for the operator's agreed forecast changes (user,
 * 2026-12-14): filing one, and following the newest as the workflows move
 * them along.
 */
export interface GitHub {
  /** Files an issue and gives its address. */
  file: (issue: Issue) => Promise<{ url: string }>
  /** The newest changes, newest first, each at its stage. */
  changes: () => Promise<ForecastChange[]>
  /**
   * Has GitHub act on the operator's decision on a change waiting for it,
   * and gives the stage it moves to; throws `NotWaiting` for one that isn't.
   */
  decide: (
    number: number,
    decision: ChangeDecision,
  ) => Promise<{ stage: ChangeStage }>
  /**
   * When each pull request opened from `since` (an instant) on was opened,
   * newest first: the newest 100 at most, far more than the site's 14 days
   * hold (user, 2026-12-14).
   */
  pullsOpened: (since: string) => Promise<string[]>
}

/** A decision on a change that isn't waiting on the operator. */
export class NotWaiting extends Error {
  constructor() {
    super('The change is not waiting on the operator.')
  }
}

/** Who leaves the summary: the workflow, not anyone who can comment. */
const WORKFLOW_LOGIN = 'github-actions[bot]'

/** Past this, GitHub's answer is given up on. */
const GITHUB_TIMEOUT_MS = 15_000
const API = `https://api.github.com/repos/${GITHUB_REPO}`

interface IssueReply {
  number?: unknown
  title?: unknown
  html_url?: unknown
  created_at?: unknown
  updated_at?: unknown
  body?: unknown
  labels?: { name?: unknown }[]
}

const labelsOf = (reply: IssueReply) =>
  (reply.labels ?? []).flatMap((label) =>
    typeof label.name === 'string' ? [label.name] : [],
  )

/** A change from GitHub's issue, or null if it can't be read. */
function changeOf(reply: IssueReply): ForecastChange | null {
  const { number, title, html_url, created_at, updated_at } = reply
  if (
    typeof number !== 'number' ||
    typeof title !== 'string' ||
    typeof html_url !== 'string' ||
    typeof created_at !== 'string'
  )
    return null
  const pulls = new URL(`https://github.com/${GITHUB_REPO}/pulls`)
  pulls.searchParams.set('q', `is:pr head:${changeBranch(number)}`)
  return {
    number,
    title,
    url: html_url,
    pullUrl: pulls.toString(),
    stage: stageOf(labelsOf(reply)),
    openedAt: created_at,
    updatedAt: typeof updated_at === 'string' ? updated_at : created_at,
    instruction: instructionIn(reply.body),
    summary: null,
  }
}

interface CommentReply {
  user?: { login?: unknown }
  body?: unknown
}

/** The stages whose changes say what they did, or why they stopped. */
const SAYS_WHAT: ReadonlySet<ChangeStage> = new Set([
  ChangeStage.APPROVING,
  ChangeStage.STOPPED,
])

/** The newest summary the workflow left among an issue's comments. */
function summaryIn(comments: unknown): string | null {
  if (!Array.isArray(comments)) return null
  const left = (comments as CommentReply[]).filter(
    ({ user, body }) =>
      user?.login === WORKFLOW_LOGIN &&
      typeof body === 'string' &&
      body.startsWith(SUMMARY_MARK),
  )
  const newest = left.at(-1)
  return newest ? String(newest.body).slice(SUMMARY_MARK.length).trim() : null
}

/**
 * GitHub's issues, with a token that may only read and write the repo's
 * issues (user, 2026-12-14); its pull requests it reads as anyone may, the
 * repo being public.
 */
export function githubIssues(token: string): GitHub {
  const call = async (path: string, init: RequestInit = {}) => {
    const response = await fetch(`${API}${path}`, {
      ...init,
      headers: {
        [Header.AUTHORIZATION]: bearer(token),
        Accept: 'application/vnd.github+json',
        [Header.CONTENT_TYPE]: ContentType.JSON,
        [Header.USER_AGENT]: SITE_USER_AGENT,
      },
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    })
    if (!response.ok) throw new Error(`GitHub answered ${response.status}.`)
    return response.json()
  }
  return {
    async pullsOpened(since) {
      const query = new URLSearchParams({
        state: 'all',
        sort: 'created',
        direction: 'desc',
        per_page: '100',
      })
      const pulls: unknown = await call(`/pulls?${query}`)
      if (!Array.isArray(pulls))
        throw new Error('GitHub gave no pull requests.')
      const from = Date.parse(since)
      return pulls.flatMap(({ created_at }: { created_at?: unknown }) =>
        typeof created_at === 'string' && Date.parse(created_at) >= from
          ? [created_at]
          : [],
      )
    },
    async file(issue) {
      const reply = (await call('/issues', {
        method: Method.POST,
        body: JSON.stringify(issue),
      })) as IssueReply
      const { html_url } = reply
      if (typeof html_url !== 'string')
        throw new Error("GitHub didn't say where the issue is.")
      // A label GitHub dropped would leave the issue there with nothing to
      // make the change (review, 2026-12-14).
      const kept = new Set(labelsOf(reply))
      if (!issue.labels.every((label) => kept.has(label)))
        throw new Error(`GitHub dropped a label: ${html_url}`)
      return { url: html_url }
    },
    async changes() {
      const query = new URLSearchParams({
        labels: CHANGE_LABEL,
        state: 'all',
        sort: 'created',
        direction: 'desc',
        per_page: String(CHANGES_SHOWN),
      })
      const reply = await call(`/issues?${query}`)
      if (!Array.isArray(reply)) throw new Error('Not a list of issues.')
      const changes = (reply as IssueReply[]).flatMap((issue) => {
        const change = changeOf(issue)
        return change ? [change] : []
      })
      // What a change waiting on the operator does, for them to decide on,
      // and why a stopped one stopped (user, 2026-12-14); without it, the
      // page points to GitHub.
      return Promise.all(
        changes.map(async (change) =>
          SAYS_WHAT.has(change.stage)
            ? {
                ...change,
                summary: await call(
                  `/issues/${change.number}/comments?per_page=100`,
                ).then(summaryIn, () => null),
              }
            : change,
        ),
      )
    },
    async decide(number, decision) {
      const issue = (await call(`/issues/${number}`)) as IssueReply
      if (stageOf(labelsOf(issue)) !== ChangeStage.APPROVING)
        throw new NotWaiting()
      const stage = DECISION_STAGE[decision]
      // The stage at once, so the page moves on; the decision's label has
      // the workflow merge and deploy, or close, the pull request.
      const labels = [
        CHANGE_LABEL,
        `${STAGE_LABEL}${stage}`,
        DECISION_LABEL[decision],
      ]
      const kept = await call(`/issues/${number}/labels`, {
        method: Method.PUT,
        body: JSON.stringify({ labels }),
      })
      const names = new Set(
        Array.isArray(kept)
          ? labelsOf({ labels: kept as IssueReply['labels'] })
          : [],
      )
      if (!labels.every((label) => names.has(label)))
        throw new Error(`GitHub dropped a label on issue ${number}.`)
      return { stage }
    },
  }
}
