import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose'
import { StaffRole, type PersonRole } from '../shared/people'

/** Where Cloudflare Access puts its signed token for the app (D2). */
export const ACCESS_HEADER = 'Cf-Access-Jwt-Assertion'

export interface AuthEnv {
  /** `https://<team>.cloudflareaccess.com` */
  ACCESS_TEAM_DOMAIN?: string
  /** The Access application's audience (AUD) tag. */
  ACCESS_AUD?: string
  /**
   * The track operators, one or more, comma-separated: a secret, so the
   * emails stay out of the public repo
   * (`npx wrangler secret put ADMIN_EMAILS`). With none
   * listed, nobody is let in, even with a valid Access token, nor anyone
   * on the People list (PLAN item 20).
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
  NOT_ADMIN:
    'Admin sign-in refused: the email is not on ADMIN_EMAILS or the People list.',
} as const

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/** A request to the site running on this computer, never the live site. */
export const isLocal = (request: Request) =>
  LOCAL_HOSTS.has(new URL(request.url).hostname)

/** Who's signed in to the admin, and as what. */
export interface Staff {
  email: string
  role: StaffRole
}

/** A person's role on the People list, by their lower-case email, or null. */
export type LookUpPerson = (email: string) => Promise<PersonRole | null>

const nobodyElse: LookUpPerson = async () => null

/**
 * Who's signed in, or null. Once Access is set up, only a valid Access token
 * for this application counts, for an email on ADMIN_EMAILS (the operator)
 * or on the People list (`lookUp`), and nobody at all while ADMIN_EMAILS is
 * empty. (Access's own policy should allow only them too; this holds if it
 * doesn't.) Before then everyone is refused, except a localhost dev server
 * with DEV_ADMIN_EMAIL set, as the operator.
 */
export async function signedIn(
  request: Request,
  env: AuthEnv,
  keysFor: KeysFor = accessKeys,
  lookUp: LookUpPerson = nobodyElse,
): Promise<Staff | null> {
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
    const owners = admins(env)
    if (typeof email === 'string' && owners.size > 0) {
      const lower = email.toLowerCase()
      if (owners.has(lower)) return { email, role: StaffRole.OWNER }
      const role = await lookUp(lower)
      if (role !== null) return { email, role }
    }
    console.warn(Refused.NOT_ADMIN)
    return null
  }
  return isLocal(request) && env.DEV_ADMIN_EMAIL
    ? { email: env.DEV_ADMIN_EMAIL, role: StaffRole.OWNER }
    : null
}

/** The operator's emails, in lower case: ADMIN_EMAILS. */
export function admins(env: AuthEnv): Set<string> {
  return new Set(
    (env.ADMIN_EMAILS ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email !== ''),
  )
}
