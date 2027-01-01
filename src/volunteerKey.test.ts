// @vitest-environment jsdom
// A `__Host-` cookie is taken only over https.
// @vitest-environment-options {"url":"https://track.example.org/"}
import { afterEach, describe, expect, it } from 'vitest'
import { VOLUNTEER_COOKIE } from '../shared/crew'
import { VOLUNTEER_KEY, isSignedUp, volunteerKey } from './volunteerKey'

/** A secret as a browser makes one. */
const SECRET = 'carried-from-safari-'.padEnd(43, 'x')

const carry = (value: string) => {
  document.cookie = `${VOLUNTEER_COOKIE}=${value}; path=/; secure`
}

afterEach(() => {
  localStorage.clear()
  document.cookie = `${VOLUNTEER_COOKIE}=; max-age=0; path=/; secure`
})

// An iPhone copies the site's cookies into the Home Screen app when it's
// added, but none of Safari's storage (the user's test, 2027-01-01).
describe('a sign-up carried into the Home Screen app', () => {
  it("takes the secret from the site's cookie when it keeps none", () => {
    carry(SECRET)
    expect(volunteerKey()).toBe(SECRET)
    expect(localStorage.getItem(VOLUNTEER_KEY)).toBe(SECRET)
  })

  it('keeps its own secret over the cookie', () => {
    localStorage.setItem(VOLUNTEER_KEY, 'own-secret-'.padEnd(43, 'y'))
    carry(SECRET)
    expect(volunteerKey()).toBe('own-secret-'.padEnd(43, 'y'))
  })

  it("makes its own when the cookie isn't a secret", () => {
    carry('not a secret')
    const made = volunteerKey()
    expect(made).not.toBe('not a secret')
    expect(made).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })

  it("finds it among the site's other cookies, and not in one named like it", () => {
    document.cookie = 'first=1; path=/'
    document.cookie = `x${VOLUNTEER_COOKIE}=${'not-ours-'.padEnd(43, 'z')}; path=/`
    expect(document.cookie.indexOf(VOLUNTEER_COOKIE)).toBeGreaterThan(0)
    expect(volunteerKey()).not.toBe('not-ours-'.padEnd(43, 'z'))
    localStorage.clear()
    carry(SECRET)
    expect(document.cookie.startsWith(VOLUNTEER_COOKIE)).toBe(false)
    expect(volunteerKey()).toBe(SECRET)
    document.cookie = 'first=; max-age=0; path=/'
    document.cookie = `x${VOLUNTEER_COOKIE}=; max-age=0; path=/`
  })

  // Only this site, over https, can set it (review, 2027-01-01).
  it('takes only a cookie the browser kept as https-only', () => {
    expect(VOLUNTEER_COOKIE.startsWith('__Host-')).toBe(true)
    document.cookie = `${VOLUNTEER_COOKIE}=${SECRET}; path=/`
    expect(volunteerKey()).not.toBe(SECRET)
  })

  it('makes its own with no cookie', () => {
    expect(volunteerKey()).toMatch(/^[A-Za-z0-9_-]{43}$/)
  })

  // The site sets it only for a phone on the list, so the front page's star
  // says "My races" in the app before the volunteer page has been opened.
  it('counts as signed up with the cookie, as with the hint', () => {
    expect(isSignedUp()).toBe(false)
    carry(SECRET)
    expect(isSignedUp()).toBe(true)
  })
})
