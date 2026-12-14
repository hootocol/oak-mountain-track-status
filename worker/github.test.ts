import { afterEach, describe, expect, it, vi } from 'vitest'
import { CHANGE_LABEL, ChangeStage } from '../shared/forecastReview'
import { GITHUB_REPO, changeBranch, githubIssues } from './github'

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
