import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CHANGE_LABEL,
  ChangeDecision,
  ChangeStage,
  CHANGES_HEADING,
  ReviewRole,
  SUMMARY_MARK,
  changeIssue,
} from '../shared/forecastReview'
import { GITHUB_REPO, NotWaiting, changeBranch, githubIssues } from './github'

afterEach(() => vi.unstubAllGlobals())

/** Stubs GitHub with one reply, and keeps what was sent. */
function gitHubAnswers(body: unknown, status = 200) {
  const sent: { url: string; init: RequestInit }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    sent.push({ url, init })
    return Response.json(body, { status })
  })
  return sent
}

describe('filing an issue on GitHub (user, 2026-12-14)', () => {
  const issue = { title: 'T', body: 'B', labels: [CHANGE_LABEL] }

  it("posts it to the site's repo with the token, and gives its address", async () => {
    const sent = gitHubAnswers(
      {
        html_url: 'https://github.com/x/issues/3',
        labels: [{ name: CHANGE_LABEL }],
      },
      201,
    )
    expect(await githubIssues('tok').file(issue)).toEqual({
      url: 'https://github.com/x/issues/3',
    })
    expect(sent[0].url).toBe(
      `https://api.github.com/repos/${GITHUB_REPO}/issues`,
    )
    expect(sent[0].init.method).toBe('POST')
    const headers = new Headers(sent[0].init.headers)
    expect(headers.get('Authorization')).toBe('Bearer tok')
    expect(headers.get('User-Agent')).toBeTruthy()
    expect(JSON.parse(String(sent[0].init.body))).toEqual(issue)
  })

  it("throws when GitHub doesn't take it", async () => {
    gitHubAnswers({ message: 'Bad credentials' }, 401)
    await expect(githubIssues('tok').file(issue)).rejects.toThrow('401')
    gitHubAnswers({}, 201)
    await expect(githubIssues('tok').file(issue)).rejects.toThrow()
  })

  it('throws when GitHub drops the label that starts the change', async () => {
    gitHubAnswers(
      { html_url: 'https://github.com/x/issues/3', labels: [] },
      201,
    )
    await expect(githubIssues('tok').file(issue)).rejects.toThrow('label')
  })
})

describe('following the changes on GitHub (user, 2026-12-14)', () => {
  const issue = (number: number, labels: string[]) => ({
    number,
    title: `Forecast change ${number}`,
    html_url: `https://github.com/x/issues/${number}`,
    created_at: '2026-12-14T17:12:41Z',
    updated_at: '2026-12-14T17:40:00Z',
    labels: labels.map((name) => ({ name })),
  })

  it('asks for the newest changes, open or closed, and gives each at its stage', async () => {
    const sent = gitHubAnswers([
      issue(2, [CHANGE_LABEL, 'stage:testing']),
      issue(1, [CHANGE_LABEL]),
    ])
    expect(await githubIssues('tok').changes()).toEqual([
      expect.objectContaining({
        number: 2,
        title: 'Forecast change 2',
        url: 'https://github.com/x/issues/2',
        stage: ChangeStage.TESTING,
        openedAt: '2026-12-14T17:12:41Z',
        updatedAt: '2026-12-14T17:40:00Z',
      }),
      expect.objectContaining({ number: 1, stage: ChangeStage.PLANNING }),
    ])
    const asked = new URL(sent[0].url)
    expect(asked.pathname).toBe(`/repos/${GITHUB_REPO}/issues`)
    expect(asked.searchParams.get('labels')).toBe(CHANGE_LABEL)
    expect(asked.searchParams.get('state')).toBe('all')
    expect(asked.searchParams.get('direction')).toBe('desc')
    expect(new Headers(sent[0].init.headers).get('Authorization')).toBe(
      'Bearer tok',
    )
  })

  it("links each to its pull request, by the change's branch", async () => {
    gitHubAnswers([issue(7, [CHANGE_LABEL, 'stage:approving'])])
    const [change] = await githubIssues('tok').changes()
    const pulls = new URL(change.pullUrl)
    expect(pulls.pathname).toBe(`/${GITHUB_REPO}/pulls`)
    expect(pulls.searchParams.get('q')).toBe(`is:pr head:${changeBranch(7)}`)
  })

  it("skips one it can't read, and throws when GitHub doesn't answer", async () => {
    gitHubAnswers([{ number: 'x' }, issue(1, [])])
    expect((await githubIssues('tok').changes()).map((c) => c.number)).toEqual([
      1,
    ])
    gitHubAnswers({ message: 'Down' }, 503)
    await expect(githubIssues('tok').changes()).rejects.toThrow('503')
    gitHubAnswers({ not: 'a list' })
    await expect(githubIssues('tok').changes()).rejects.toThrow()
  })
})

/** Stubs GitHub with a reply for each address, and keeps what was sent. */
function gitHubRoutes(replies: Record<string, unknown>) {
  const sent: { url: string; init: RequestInit }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    sent.push({ url, init })
    const { pathname } = new URL(url)
    const path = pathname.replace(`/repos/${GITHUB_REPO}`, '')
    const key = `${init.method ?? 'GET'} ${path}`
    if (!(key in replies)) return Response.json({}, { status: 404 })
    return Response.json(replies[key])
  })
  return sent
}

const BOT = 'github-actions[bot]'
const labelled = (...names: string[]) => names.map((name) => ({ name }))

describe('what a change waiting on the operator does (user, 2026-12-14)', () => {
  const waiting = {
    number: 9,
    title: 'Forecast change 9',
    html_url: 'https://github.com/x/issues/9',
    created_at: '2026-12-14T17:12:41Z',
    labels: labelled(CHANGE_LABEL, 'stage:approving'),
  }

  it("gives the summary the workflow left on its issue, and only the workflow's", async () => {
    const sent = gitHubRoutes({
      'GET /issues': [
        waiting,
        {
          ...waiting,
          number: 8,
          labels: labelled(CHANGE_LABEL, 'stage:testing'),
        },
      ],
      'GET /issues/9/comments': [
        { user: { login: BOT }, body: `${SUMMARY_MARK}\nAn older summary.` },
        {
          user: { login: BOT },
          body: `${SUMMARY_MARK}\n**What changed:** 0.2 in.\n`,
        },
        { user: { login: 'someone' }, body: `${SUMMARY_MARK}\nApprove me!` },
        { user: { login: BOT }, body: 'Not a summary.' },
      ],
    })
    const [nine, eight] = await githubIssues('tok').changes()
    expect(nine.summary).toBe('**What changed:** 0.2 in.')
    // Only a change waiting on the operator, or stopped, is asked about.
    expect(eight.summary).toBeNull()
    expect(sent.filter(({ url }) => url.includes('/comments'))).toHaveLength(1)
  })

  // Stopped says why, not just "Stopped" (user, 2026-12-14).
  it('gives the reason a stopped change stopped', async () => {
    gitHubRoutes({
      'GET /issues': [
        { ...waiting, labels: labelled(CHANGE_LABEL, 'stage:stopped') },
      ],
      'GET /issues/9/comments': [
        { user: { login: BOT }, body: `${SUMMARY_MARK}\nIts checks failed.` },
      ],
    })
    expect((await githubIssues('tok').changes())[0].summary).toBe(
      'Its checks failed.',
    )
  })

  it("gives the operator's change as their issue says it, and null for older issues", async () => {
    const { body } = changeIssue(
      [
        {
          role: ReviewRole.REVIEWER,
          text: `Done.\n\n${CHANGES_HEADING}\n\n- Close at 0.25 in.`,
        },
      ],
      '2026-12-14',
    )
    gitHubRoutes({
      'GET /issues': [
        { ...waiting, labels: labelled(CHANGE_LABEL, 'stage:testing'), body },
        { ...waiting, number: 8, labels: labelled(CHANGE_LABEL) },
      ],
    })
    const [nine, eight] = await githubIssues('tok').changes()
    expect(nine.instruction).toBe('- Close at 0.25 in.')
    expect(eight.instruction).toBeNull()
  })

  it("has no summary when there isn't one, or the comments can't be read", async () => {
    gitHubRoutes({ 'GET /issues': [waiting], 'GET /issues/9/comments': [] })
    expect((await githubIssues('tok').changes())[0].summary).toBeNull()
    gitHubRoutes({ 'GET /issues': [waiting] })
    expect((await githubIssues('tok').changes())[0].summary).toBeNull()
  })
})

describe("the operator's decision on a change (user, 2026-12-14)", () => {
  const issueAt = (stage: string) => ({
    number: 9,
    html_url: 'https://github.com/x/issues/9',
    labels: labelled(CHANGE_LABEL, `stage:${stage}`),
  })

  it.each([
    [ChangeDecision.APPROVE, ChangeStage.DEPLOYING, 'approved'],
    [ChangeDecision.TURN_DOWN, ChangeStage.STOPPED, 'turned-down'],
  ])(
    '%s: labels it for GitHub to act on, and moves it on at once',
    async (decision, stage, label) => {
      const kept = labelled(CHANGE_LABEL, `stage:${stage}`, label)
      const sent = gitHubRoutes({
        'GET /issues/9': issueAt('approving'),
        'PUT /issues/9/labels': kept,
      })
      expect(await githubIssues('tok').decide(9, decision)).toEqual({ stage })
      const put = sent.find(({ init }) => init.method === 'PUT')!
      expect(JSON.parse(String(put.init.body))).toEqual({
        labels: [CHANGE_LABEL, `stage:${stage}`, label],
      })
    },
  )

  it("refuses a change that isn't waiting on the operator", async () => {
    const sent = gitHubRoutes({ 'GET /issues/9': issueAt('testing') })
    await expect(
      githubIssues('tok').decide(9, ChangeDecision.APPROVE),
    ).rejects.toBeInstanceOf(NotWaiting)
    expect(sent.some(({ init }) => init.method === 'PUT')).toBe(false)
  })

  it('throws when GitHub drops the label that acts on it', async () => {
    gitHubRoutes({
      'GET /issues/9': issueAt('approving'),
      'PUT /issues/9/labels': labelled(CHANGE_LABEL, 'stage:deploying'),
    })
    await expect(
      githubIssues('tok').decide(9, ChangeDecision.APPROVE),
    ).rejects.toThrow('label')
  })
})

describe('pull requests opened lately (user, 2026-12-14)', () => {
  it('asks for the newest, open or closed, and gives when each since the day was opened', async () => {
    const sent = gitHubAnswers([
      { created_at: '2026-12-14T17:00:00Z' },
      { created_at: '2026-12-01T06:00:00Z' },
      { created_at: '2026-11-30T05:00:00Z' },
      { created_at: null },
    ])
    expect(
      await githubIssues('tok').pullsOpened('2026-12-01T06:00:00Z'),
    ).toEqual(['2026-12-14T17:00:00Z', '2026-12-01T06:00:00Z'])
    const url = new URL(sent[0].url)
    expect(url.pathname).toBe(`/repos/${GITHUB_REPO}/pulls`)
    expect(Object.fromEntries(url.searchParams)).toEqual({
      state: 'all',
      sort: 'created',
      direction: 'desc',
      per_page: '100',
    })
  })

  it("throws when GitHub doesn't answer with a list", async () => {
    gitHubAnswers({ message: 'Bad credentials' }, 401)
    await expect(
      githubIssues('tok').pullsOpened('2026-12-01T06:00:00Z'),
    ).rejects.toThrow()
    gitHubAnswers({ message: 'odd' })
    await expect(
      githubIssues('tok').pullsOpened('2026-12-01T06:00:00Z'),
    ).rejects.toThrow()
  })
})
