import { afterEach, describe, expect, it, vi } from 'vitest'
import { GITHUB_REPO, githubIssues } from './github'

afterEach(() => vi.unstubAllGlobals())

describe('filing an issue on GitHub (user, 2026-12-14)', () => {
  const issue = { title: 'T', body: 'B', labels: ['forecast-change'] }

  it("posts it to the site's repo with the token, and gives its address", async () => {
    let sent: { url: string; init: RequestInit } | undefined
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      sent = { url, init }
      return Response.json(
        {
          html_url: 'https://github.com/x/issues/3',
          labels: [{ name: 'forecast-change' }],
        },
        { status: 201 },
      )
    })
    expect(await githubIssues('tok')(issue)).toEqual({
      url: 'https://github.com/x/issues/3',
    })
    expect(sent?.url).toBe(`https://api.github.com/repos/${GITHUB_REPO}/issues`)
    expect(sent?.init.method).toBe('POST')
    const headers = new Headers(sent?.init.headers)
    expect(headers.get('Authorization')).toBe('Bearer tok')
    expect(headers.get('User-Agent')).toBeTruthy()
    expect(JSON.parse(String(sent?.init.body))).toEqual(issue)
  })

  it("throws when GitHub doesn't take it", async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({ message: 'Bad credentials' }, { status: 401 }),
    )
    await expect(githubIssues('tok')(issue)).rejects.toThrow('401')
    vi.stubGlobal('fetch', async () => Response.json({}, { status: 201 }))
    await expect(githubIssues('tok')(issue)).rejects.toThrow()
  })

  it('throws when GitHub drops the label that starts the change', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json(
        { html_url: 'https://github.com/x/issues/3', labels: [] },
        { status: 201 },
      ),
    )
    await expect(githubIssues('tok')(issue)).rejects.toThrow('label')
  })
})
