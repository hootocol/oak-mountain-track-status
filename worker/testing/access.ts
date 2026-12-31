import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose'
import type { KeysFor } from '../auth'

/** A made-up Cloudflare Access team and application, for tests. */
export const TEAM = 'https://oakmountain.cloudflareaccess.com'
export const AUD = 'aud-tag-for-admin'

/**
 * Access as tests see it: `sign` makes the token Access would give someone
 * signed in with `email`, and `keysFor` checks it, as the live keys would.
 */
export async function fakeAccess(): Promise<{
  sign: (email: string) => Promise<string>
  keysFor: KeysFor
}> {
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' }
  const keys = createLocalJWKSet({ keys: [jwk] })
  return {
    sign: (email) =>
      new SignJWT({ email })
        .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
        .setIssuer(TEAM)
        .setAudience(AUD)
        .setIssuedAt()
        .setExpirationTime('1h')
        .sign(privateKey),
    keysFor: () => keys,
  }
}
