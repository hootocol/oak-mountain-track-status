import { decodeProtectedHeader, importJWK, jwtVerify } from 'jose'
import { describe, expect, it } from 'vitest'
import { fromBase64Url, toBase64Url } from '../shared/base64url'
import { encryptMessage, publicKeyOf, pushRequest, vapid } from './webPush'

// The worked example in RFC 8291, section 5 and appendix A.
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  receiverPublic:
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  senderPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  senderPublic:
    'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml' +
    'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT' +
    'pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
}

/** An EC P-256 private key as a JWK, from its raw private and public parts. */
function jwk(privateKey: string, publicKey: string): JsonWebKey {
  const point = fromBase64Url(publicKey)
  return {
    kty: 'EC',
    crv: 'P-256',
    d: privateKey,
    x: toBase64Url(point.slice(1, 33)),
    y: toBase64Url(point.slice(33, 65)),
  }
}

const SENDER = jwk(RFC.senderPrivate, RFC.senderPublic)
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/abc123'
const NOW = new Date('2026-12-18T18:00:00Z')

describe('push message encryption (RFC 8291)', () => {
  it("matches the standard's worked example", async () => {
    const body = await encryptMessage(
      RFC.plaintext,
      { p256dh: RFC.receiverPublic, auth: RFC.auth },
      { salt: fromBase64Url(RFC.salt), sender: SENDER },
    )
    expect(toBase64Url(body)).toBe(RFC.body)
  })

  it('uses a fresh salt and key for every message', async () => {
    const target = { p256dh: RFC.receiverPublic, auth: RFC.auth }
    const [a, b] = await Promise.all([
      encryptMessage(RFC.plaintext, target),
      encryptMessage(RFC.plaintext, target),
    ])
    // Salt (16 bytes), record size (4), key length (1), then the sender key.
    expect(a.length).toBe(b.length)
    expect(toBase64Url(a.slice(0, 16))).not.toBe(toBase64Url(b.slice(0, 16)))
    expect(toBase64Url(a.slice(21, 86))).not.toBe(toBase64Url(b.slice(21, 86)))
    expect(toBase64Url(a.slice(21, 86))).not.toBe(RFC.senderPublic)
  })
})

describe('the request to the push service', () => {
  it('is encrypted, short-lived and signed with the site key (VAPID)', async () => {
    const request = await pushRequest(
      { endpoint: ENDPOINT, p256dh: RFC.receiverPublic, auth: RFC.auth },
      RFC.plaintext,
      await vapid(ENDPOINT, SENDER, NOW),
    )
    expect(request.method).toBe('POST')
    expect(request.url).toBe(ENDPOINT)
    expect(request.headers.get('Content-Encoding')).toBe('aes128gcm')
    expect(request.headers.get('TTL')).toBe(String(12 * 60 * 60))
    expect((await request.arrayBuffer()).byteLength).toBe(
      86 + RFC.plaintext.length + 1 + 16,
    )

    const [, token, key] =
      /^vapid t=([^,]+), k=(.+)$/.exec(
        request.headers.get('Authorization') ?? '',
      ) ?? []
    expect(key).toBe(RFC.senderPublic)
    expect(publicKeyOf(SENDER)).toBe(RFC.senderPublic)
    expect(decodeProtectedHeader(token)).toMatchObject({ alg: 'ES256' })
    const { x, y } = SENDER
    const { payload } = await jwtVerify(
      token,
      await importJWK({ kty: 'EC', crv: 'P-256', x, y }, 'ES256'),
      { currentDate: NOW },
    )
    expect(payload).toEqual({
      aud: 'https://fcm.googleapis.com',
      sub: 'https://bmxtrackstatus.com',
      exp: NOW.getTime() / 1000 + 12 * 60 * 60,
    })
  })
})
