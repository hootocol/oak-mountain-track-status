import { describe, expect, it } from 'vitest'
import packageJson from '../package.json'
import { RELEASES, isNewerVersion } from './releases'

const SEMVER = /^\d+\.\d+\.\d+$/

describe('the release notes (user, 2026-12-13)', () => {
  it('starts at 1.0.0 and goes up, newest first, never skipping back', () => {
    expect(RELEASES.at(-1)?.version).toBe('1.0.0')
    for (const release of RELEASES) expect(release.version).toMatch(SEMVER)
    RELEASES.slice(1).forEach((older, i) => {
      expect(isNewerVersion(RELEASES[i].version, older.version)).toBe(true)
      expect(RELEASES[i].date >= older.date).toBe(true)
    })
  })

  it('is the version the site is built as', () => {
    expect(RELEASES[0].version).toBe(packageJson.version)
  })

  it('says something about each release, in short lines', () => {
    for (const release of RELEASES) {
      const kinds = [release.newThings, release.improved, release.fixed]
      // A kind with nothing in it is left out, not left empty.
      for (const kind of kinds)
        expect(kind === undefined || kind.length > 0).toBe(true)
      const changes = kinds.flatMap((kind) => kind ?? [])
      expect(release.title.length).toBeGreaterThan(0)
      expect(changes.length).toBeGreaterThan(0)
      for (const { what, how } of changes) {
        expect(what.length).toBeLessThan(220)
        expect((how ?? '').length).toBeLessThan(220)
      }
    }
  })

  it('shows how to use, or try, everything new (user, 2026-12-13)', () => {
    for (const release of RELEASES)
      for (const change of release.newThings ?? [])
        expect(change.how, change.what).toBeTruthy()
  })

  it('compares versions number by number', () => {
    expect(isNewerVersion('1.10.0', '1.9.0')).toBe(true)
    expect(isNewerVersion('1.2.1', '1.2.0')).toBe(true)
    expect(isNewerVersion('2.0.0', '1.99.99')).toBe(true)
    expect(isNewerVersion('1.2.0', '1.2.0')).toBe(false)
    expect(isNewerVersion('1.2.0', '1.3.0')).toBe(false)
  })
})
