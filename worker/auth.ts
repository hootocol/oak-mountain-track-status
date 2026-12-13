import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'

/** Where Cloudflare Access puts its signed token for the app (D2). */
export const ACCESS_HEADER = 'Cf-Access-Jwt-Assertion'

export interface AuthEnv {
  /** `https://<team>.cloudflareaccess.com` */
  ACCESS_TEAM_DOMAIN?: string
  /** The Access application's audience (AUD) tag. */
  ACCESS_AUD?: string
  /**
   * Who may change things, comma-separated: a secret, so the emails stay out
   * of the public repo (`npx wrangler secret put ADMIN_EMAILS`). With none
   * listed, nobody is let in, even with a valid Access token.
   */
  ADMIN_EMAILS?: string
  /** Local dev only (.dev.vars): who the admin is on a localhost server. */
  DEV_ADMIN_EMAIL?: string
}

export type KeysFor = (teamDomain: string) => JWTVerifyGetKey

const teamKeys = new Map<string, JWTVerifyGetKey>()

/** The team's signing keys, fetched by `jose` and cached between requests. */
export const accessKeys: KeysFor = (team) => {
  let keys = teamKeys.get(team)
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`${team}/cdn-cgi/access/certs`))
    teamKeys.set(team, keys)
  }
  return keys
}

/**
 * Why a live sign-in was refused, logged so it can be found with
 * `wrangler tail`. Never the email: who tried isn't needed to fix it.
 */
export const Refused = {
  NO_TOKEN: 'Admin sign-in refused: no Access token on the request.',
  UNVERIFIED: 'Admin sign-in refused: the Access token did not verify.',
  NOT_ADMIN: 'Admin sign-in refused: the email is not on ADMIN_EMAILS.',
} as const

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * The signed-in admin's email, or null. Once Access is set up, only a valid
 * Access token for this application, for an email on ADMIN_EMAILS, counts.
 * (Access's own policy should allow only them too; this holds if it doesn't.) Before then everyone is refused,
 * except a localhost dev server with DEV_ADMIN_EMAIL set.
 */
export async function adminEmail(
  request: Request,
  env: AuthEnv,
  keysFor: KeysFor = accessKeys,
): Promise<string | null> {
  const team = env.ACCESS_TEAM_DOMAIN?.replace(/\/+$/, '')
  const audience = env.ACCESS_AUD
  if (team || audience) {
    const token = request.headers.get(ACCESS_HEADER)
    if (!team || !audience) return null
    if (!token) {
      console.warn(Refused.NO_TOKEN)
      return null
    }
    let email: unknown
    try {
      ;({
        payload: { email },
      } = await jwtVerify(token, keysFor(team), { issuer: team, audience }))
    } catch (error) {
      // jose's error code says which check failed: issuer, audience, signature.
      console.warn(Refused.UNVERIFIED, (error as { code?: string }).code)
      return null
    }
    if (typeof email === 'string' && admins(env).has(email.toLowerCase())) {
      return email
    }
    console.warn(Refused.NOT_ADMIN)
    return null
  }
  const local = LOCAL_HOSTS.has(new URL(request.url).hostname)
  return local && env.DEV_ADMIN_EMAIL ? env.DEV_ADMIN_EMAIL : null
}

function admins(env: AuthEnv): Set<string> {
  return new Set(
    (env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email !== ''),
  )
}
