import { ContentType, Header, Method } from '../shared/http'
import { SignJWT, importJWK } from 'jose'
import { fromBase64Url, toBase64Url } from '../shared/base64url'

/**
 * Web push (D28): a message encrypted for one browser (RFC 8291, aes128gcm)
 * and signed with the site's own key (VAPID, RFC 8292), so push services
 * know it's from this site.
 */

/** Where one browser takes its alerts, and its keys, as the browser gives them. */
export interface PushTarget {
  endpoint: string
  /** The browser's P-256 public key, base64url. */
  p256dh: string
  /** Its 16-byte authentication secret, base64url. */
  auth: string
}

/** Who the push services can contact about this site's messages. */
const VAPID_SUBJECT = 'https://bmxtrackstatus.com'

/** An alert not delivered in 12 hours is old news: the push service drops it. */
const TIME_TO_LIVE = 12 * 60 * 60

/** One record holds the whole message (RFC 8291, section 4). */
const RECORD_SIZE = 4096

const EC = { name: 'ECDH', namedCurve: 'P-256' } as const
const text = new TextEncoder()

const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

async function hmac(key: Uint8Array<ArrayBuffer>, data: Uint8Array) {
  const k = await crypto.subtle.importKey(
    'raw',
    key,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data))
}

/** HKDF with one block of output, which is all web push needs. */
async function hkdf(
  salt: Uint8Array<ArrayBuffer>,
  secret: Uint8Array,
  info: Uint8Array,
  length: number,
) {
  const prk = await hmac(salt, secret)
  return (await hmac(prk, concat(info, Uint8Array.of(1)))).slice(0, length)
}

/** Whether a browser's key is a real P-256 public key, so it can be encrypted for. */
export async function isBrowserKey(p256dh: string): Promise<boolean> {
  try {
    await crypto.subtle.importKey('raw', fromBase64Url(p256dh), EC, false, [])
    return true
  } catch {
    return false
  }
}

/** A P-256 key's public point, uncompressed (0x04, x, y), base64url. */
export function publicKeyOf(key: JsonWebKey): string {
  return toBase64Url(
    concat(
      Uint8Array.of(4),
      fromBase64Url(key.x ?? ''),
      fromBase64Url(key.y ?? ''),
    ),
  )
}

/**
 * Encrypts `message` for one browser. A fresh salt and sender key are made
 * for every message; `fixed` is only for checking against the RFC's example.
 */
export async function encryptMessage(
  message: string,
  target: Pick<PushTarget, 'p256dh' | 'auth'>,
  fixed?: { salt: Uint8Array<ArrayBuffer>; sender: JsonWebKey },
): Promise<Uint8Array<ArrayBuffer>> {
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16))
  const sender = fixed
    ? {
        privateKey: await crypto.subtle.importKey(
          'jwk',
          fixed.sender,
          EC,
          false,
          ['deriveBits'],
        ),
        publicKey: fromBase64Url(publicKeyOf(fixed.sender)),
      }
    : await (async () => {
        const pair = (await crypto.subtle.generateKey(EC, true, [
          'deriveBits',
        ])) as CryptoKeyPair
        return {
          privateKey: pair.privateKey,
          publicKey: new Uint8Array(
            (await crypto.subtle.exportKey(
              'raw',
              pair.publicKey,
            )) as ArrayBuffer,
          ),
        }
      })()

  const browserKey = fromBase64Url(target.p256dh)
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      // Web Crypto's name for the other side's key is `public`; Cloudflare's
      // typings spell it `$public`, but the runtime takes the standard name.
      {
        name: 'ECDH',
        public: await crypto.subtle.importKey('raw', browserKey, EC, false, []),
      } as unknown as SubtleCryptoDeriveKeyAlgorithm,
      sender.privateKey,
      256,
    ),
  )
  const ikm = await hkdf(
    fromBase64Url(target.auth),
    shared,
    concat(
      text.encode('WebPush: info'),
      Uint8Array.of(0),
      browserKey,
      sender.publicKey,
    ),
    32,
  )
  const cek = await hkdf(
    salt,
    ikm,
    text.encode('Content-Encoding: aes128gcm\0'),
    16,
  )
  const nonce = await hkdf(
    salt,
    ikm,
    text.encode('Content-Encoding: nonce\0'),
    12,
  )
  const sealed = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce },
    await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']),
    // The message, then the delimiter for the last (and only) record.
    concat(text.encode(message), Uint8Array.of(2)),
  )
  const header = new Uint8Array(21)
  header.set(salt)
  new DataView(header.buffer).setUint32(16, RECORD_SIZE)
  header[20] = sender.publicKey.length
  return concat(header, sender.publicKey, new Uint8Array(sealed))
}

/**
 * The `Authorization` header that signs requests to one push service: the
 * same for every browser on it, so it can be made once per run.
 */
export async function vapid(
  endpoint: string,
  siteKey: JsonWebKey,
  now: Date,
): Promise<string> {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'ES256', typ: 'JWT' })
    .setAudience(new URL(endpoint).origin)
    .setSubject(VAPID_SUBJECT)
    .setExpirationTime(Math.floor(now.getTime() / 1000) + TIME_TO_LIVE)
    .sign(await importJWK(siteKey, 'ES256'))
  return `vapid t=${token}, k=${publicKeyOf(siteKey)}`
}

/** The request that delivers `message` to one browser through its push service. */
export async function pushRequest(
  target: PushTarget,
  message: string,
  authorization: string,
): Promise<Request> {
  return new Request(target.endpoint, {
    method: Method.POST,
    headers: {
      'Content-Encoding': 'aes128gcm',
      [Header.CONTENT_TYPE]: ContentType.BYTES,
      TTL: String(TIME_TO_LIVE),
      Urgency: 'high',
      Authorization: authorization,
    },
    body: await encryptMessage(message, target),
  })
}
