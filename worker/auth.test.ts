import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { ACCESS_HEADER, Refused, adminEmail } from './auth'

const TEAM = 'https://oakmountain.cloudflareaccess.com'
const AUD = 'aud-tag-for-admin'
const PROD = 'https://track.example.org/admin/api/me'
const LOCAL = 'http://localhost:5173/admin/api/me'

let sign: (claims: Record<string, unknown>, issuer?: string) => Promise<string>
let keysFor: (team: string) => ReturnType<typeof createLocalJWKSet>
let otherSign: typeof sign
/** The team whose keys were last asked for. */
let keysAskedFor: string | null = null

async function signer() {
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const jwk = {
    ...(await exportJWK(publicKey)),
    kid: crypto.randomUUID(),
    alg: 'RS256',
  }
  const sign = (claims: Record<string, unknown>, issuer = TEAM) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
      .setIssuer(issuer)
      .setAudience(AUD)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey)
  return { sign, jwk }
}

beforeAll(async () => {
  const access = await signer()
  sign = access.sign
  otherSign = (await signer()).sign
  keysFor = (team) => {
    keysAskedFor = team
    return createLocalJWKSet({ keys: [access.jwk] })
  }
})

const live = {
  ACCESS_TEAM_DOMAIN: TEAM,
  ACCESS_AUD: AUD,
  ADMIN_EMAILS: 'operator@example.com',
}

function request(url: string, token?: string) {
  return new Request(url, token ? { headers: { [ACCESS_HEADER]: token } } : {})
}

describe('signing in through Cloudflare Access', () => {
  it("takes the email from Access's token", async () => {
    const token = await sign({ email: 'operator@example.com' })
    expect(await adminEmail(request(PROD, token), live, keysFor)).toBe(
      'operator@example.com',
    )
  })

  it("asks the team's own keys, even with a trailing slash", async () => {
    const token = await sign({ email: 'operator@example.com' })
    keysAskedFor = null
    expect(
      await adminEmail(
        request(PROD, token),
        { ...live, ACCESS_TEAM_DOMAIN: `${TEAM}/` },
        keysFor,
      ),
    ).toBe('operator@example.com')
    expect(keysAskedFor).toBe(TEAM)
  })

  it('lets in only the admins listed, whatever the case', async () => {
    const token = await sign({ email: 'Operator@Example.com' })
    expect(
      await adminEmail(
        request(PROD, token),
        {
          ...live,
          ADMIN_EMAILS: ' helper@example.com , operator@example.com ',
        },
        keysFor,
      ),
    ).toBe('Operator@Example.com')
    const lower = await sign({ email: 'operator@example.com' })
    expect(
      await adminEmail(
        request(PROD, lower),
        { ...live, ADMIN_EMAILS: 'Operator@Example.COM' },
        keysFor,
      ),
    ).toBe('operator@example.com')
    const stranger = await sign({ email: 'someone@example.com' })
    expect(await adminEmail(request(PROD, stranger), live, keysFor)).toBeNull()
  })

  it('refuses everyone while no admins are listed', async () => {
    const token = await sign({ email: 'operator@example.com' })
    for (const ADMIN_EMAILS of ['', ' , ', undefined]) {
      expect(
        await adminEmail(
          request(PROD, token),
          { ...live, ADMIN_EMAILS },
          keysFor,
        ),
      ).toBeNull()
    }
  })

  it('refuses a request without the token', async () => {
    expect(await adminEmail(request(PROD), live, keysFor)).toBeNull()
  })

  it("refuses a token Access didn't sign", async () => {
    const token = await otherSign({ email: 'operator@example.com' })
    expect(await adminEmail(request(PROD, token), live, keysFor)).toBeNull()
  })

  it('refuses a token for another application or team', async () => {
    const token = await sign({ email: 'operator@example.com' })
    expect(
      await adminEmail(
        request(PROD, token),
        { ...live, ACCESS_AUD: 'another-app' },
        keysFor,
      ),
    ).toBeNull()
    const foreign = await sign(
      { email: 'operator@example.com' },
      'https://elsewhere.cloudflareaccess.com',
    )
    expect(await adminEmail(request(PROD, foreign), live, keysFor)).toBeNull()
  })

  it('refuses a token without an email', async () => {
    const token = await sign({})
    expect(await adminEmail(request(PROD, token), live, keysFor)).toBeNull()
  })

  it('ignores the local sign-in once Access is set up', async () => {
    expect(
      await adminEmail(
        request(LOCAL),
        { ...live, DEV_ADMIN_EMAIL: 'dev@example.com' },
        keysFor,
      ),
    ).toBeNull()
  })
})

describe('the log of a refused sign-in', () => {
  afterEach(() => vi.restoreAllMocks())

  it('says why, so a live problem can be found, but never the email', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    await adminEmail(request(PROD), live, keysFor)
    expect(warn).toHaveBeenLastCalledWith(Refused.NO_TOKEN)

    const stranger = await sign({ email: 'someone@example.com' })
    await adminEmail(request(PROD, stranger), live, keysFor)
    expect(warn).toHaveBeenLastCalledWith(Refused.NOT_ADMIN)

    const forged = await otherSign({ email: 'operator@example.com' })
    await adminEmail(request(PROD, forged), live, keysFor)
    expect(warn.mock.lastCall?.[0]).toBe(Refused.UNVERIFIED)
    expect(String(warn.mock.lastCall?.[1])).toMatch(/^ERR_/)

    expect(JSON.stringify(warn.mock.calls)).not.toContain('example.com')
  })

  it('says nothing when an admin signs in', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const token = await sign({ email: 'operator@example.com' })
    expect(await adminEmail(request(PROD, token), live, keysFor)).not.toBeNull()
    expect(warn).not.toHaveBeenCalled()
  })
})

describe('before Access is set up', () => {
  it('signs in the local dev server only', async () => {
    const dev = { DEV_ADMIN_EMAIL: 'dev@example.com' }
    expect(await adminEmail(request(LOCAL), dev, keysFor)).toBe(
      'dev@example.com',
    )
    expect(
      await adminEmail(request('http://127.0.0.1:5173/'), dev, keysFor),
    ).toBe('dev@example.com')
    expect(await adminEmail(request(PROD), dev, keysFor)).toBeNull()
  })

  it('refuses everyone when half set up', async () => {
    const token = await sign({ email: 'operator@example.com' })
    expect(
      await adminEmail(
        request(PROD, token),
        { ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: '' },
        keysFor,
      ),
    ).toBeNull()
  })

  it('refuses a valid token while the AUD tag is missing', async () => {
    const token = await sign({ email: 'operator@example.com' })
    expect(
      await adminEmail(
        request(PROD, token),
        { ACCESS_TEAM_DOMAIN: TEAM },
        keysFor,
      ),
    ).toBeNull()
  })

  it('keeps the local sign-in off once Access is half set up', async () => {
    expect(
      await adminEmail(
        request(LOCAL),
        { ACCESS_TEAM_DOMAIN: TEAM, DEV_ADMIN_EMAIL: 'dev@example.com' },
        keysFor,
      ),
    ).toBeNull()
  })

  it('refuses everyone with no local sign-in', async () => {
    expect(await adminEmail(request(LOCAL), {}, keysFor)).toBeNull()
  })
})
