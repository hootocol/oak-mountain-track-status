import { toBase64Url } from '../../shared/base64url'

/** The site's own alert key (VAPID), as the `VAPID_KEY` secret holds it. */
export async function fakeSiteKey(): Promise<string> {
  const pair = (await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign'],
  )) as CryptoKeyPair
  return JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey))
}

/** A phone's alert keys, as a browser gives them when alerts are turned on. */
export async function fakeBrowserKeys(): Promise<{
  p256dh: string
  auth: string
}> {
  const browser = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )) as CryptoKeyPair
  return {
    p256dh: toBase64Url(
      new Uint8Array(
        (await crypto.subtle.exportKey(
          'raw',
          browser.publicKey,
        )) as ArrayBuffer,
      ),
    ),
    auth: toBase64Url(new Uint8Array(16).fill(7)),
  }
}
