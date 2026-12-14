import { ContentType, Header, Method } from '../shared/http'
import { SITE_USER_AGENT } from '../shared/place'

/** The site's repo on GitHub: public. */
export const GITHUB_REPO = 'hootocol/oak-mountain-track-status'

export interface Issue {
  title: string
  body: string
  labels: string[]
}

/** Files an issue on the site's repo and gives its address. */
export type FileIssue = (issue: Issue) => Promise<{ url: string }>

/** Past this, GitHub's answer is given up on. */
const GITHUB_TIMEOUT_MS = 15_000

/**
 * GitHub's issues, with a token that may only read and write the repo's
 * issues (user, 2026-12-14): the operator's agreed changes go there for
 * Claude Code to make.
 */
export function githubIssues(token: string): FileIssue {
  return async (issue) => {
    const response = await fetch(
      `https://api.github.com/repos/${GITHUB_REPO}/issues`,
      {
        method: Method.POST,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          [Header.CONTENT_TYPE]: ContentType.JSON,
          [Header.USER_AGENT]: SITE_USER_AGENT,
        },
        body: JSON.stringify(issue),
        signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
      },
    )
    if (!response.ok) throw new Error(`GitHub answered ${response.status}.`)
    const { html_url, labels } = (await response.json()) as {
      html_url?: unknown
      labels?: { name?: unknown }[]
    }
    if (typeof html_url !== 'string')
      throw new Error("GitHub didn't say where the issue is.")
    // A label GitHub dropped would leave the issue there with nothing to
    // make the change (review, 2026-12-14).
    const kept = new Set((labels ?? []).map((label) => label.name))
    if (!issue.labels.every((label) => kept.has(label)))
      throw new Error(`GitHub dropped a label: ${html_url}`)
    return { url: html_url }
  }
}
