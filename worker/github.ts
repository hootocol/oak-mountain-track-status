import {
  CHANGES_SHOWN,
  CHANGE_LABEL,
  stageOf,
  type ForecastChange,
} from '../shared/forecastReview'
import { ContentType, Header, Method } from '../shared/http'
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
}

/** Past this, GitHub's answer is given up on. */
const GITHUB_TIMEOUT_MS = 15_000
const API = `https://api.github.com/repos/${GITHUB_REPO}`

interface IssueReply {
  number?: unknown
  title?: unknown
  html_url?: unknown
  created_at?: unknown
  labels?: { name?: unknown }[]
}

const labelsOf = (reply: IssueReply) =>
  (reply.labels ?? []).flatMap((label) =>
    typeof label.name === 'string' ? [label.name] : [],
  )

/** A change from GitHub's issue, or null if it can't be read. */
function changeOf(reply: IssueReply): ForecastChange | null {
  const { number, title, html_url, created_at } = reply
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
  }
}

/**
 * GitHub's issues, with a token that may only read and write the repo's
 * issues (user, 2026-12-14).
 */
export function githubIssues(token: string): GitHub {
  const call = async (path: string, init: RequestInit = {}) => {
    const response = await fetch(`${API}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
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
      return (reply as IssueReply[]).flatMap((issue) => {
        const change = changeOf(issue)
        return change ? [change] : []
      })
    },
  }
}
