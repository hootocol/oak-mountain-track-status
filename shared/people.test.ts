import { describe, expect, it } from 'vitest'
import {
  MAX_NAME,
  PeopleProblem,
  StaffRole,
  canManagePeople,
  readPerson,
  seesEverything,
} from './people'

/** What was read, or the problem it was turned away with. */
const person = (input: Record<string, unknown>) => {
  const read = readPerson(input)
  return 'problem' in read ? read.problem : read.person
}

describe("a person on the admin's People list (PLAN item 20)", () => {
  it('takes a name, an email and a role, tidied', () => {
    expect(
      person({
        name: '  Chris T. ',
        email: ' Chris@Example.COM ',
        role: 'lead',
      }),
    ).toEqual({ name: 'Chris T.', email: 'chris@example.com', role: 'lead' })
  })

  it('takes an admin too', () => {
    expect(
      person({ name: 'Sam K.', email: 'sam@example.com', role: 'admin' }),
    ).toMatchObject({ role: StaffRole.ADMIN })
  })

  it('needs a name, short enough to read on a phone', () => {
    for (const name of ['', '   ', 'x'.repeat(MAX_NAME + 1), 3, null]) {
      expect(person({ name, email: 'a@example.com', role: 'lead' })).toBe(
        PeopleProblem.NAME,
      )
    }
    expect(
      person({
        name: 'x'.repeat(MAX_NAME),
        email: 'a@example.com',
        role: 'lead',
      }),
    ).toMatchObject({ name: 'x'.repeat(MAX_NAME) })
  })

  it('turns away a name with a line break or other unseen character', () => {
    for (const name of [
      'Chris\nT.',
      'Chris\u0000',
      'Chris\u200b',
      'Chris\ud83d',
    ]) {
      expect(person({ name, email: 'a@example.com', role: 'lead' })).toBe(
        PeopleProblem.NAME,
      )
    }
  })

  it('needs a real-looking email', () => {
    for (const email of [
      '',
      'chris',
      'chris@',
      '@example.com',
      'chris@example',
      'chris t@example.com',
      `${'x'.repeat(250)}@example.com`,
      7,
    ]) {
      expect(person({ name: 'Chris T.', email, role: 'lead' })).toBe(
        PeopleProblem.EMAIL,
      )
    }
  })

  it('takes only Admin or Race lead: never the operator', () => {
    for (const role of ['owner', 'rider', '', undefined]) {
      expect(person({ name: 'Chris T.', email: 'a@example.com', role })).toBe(
        PeopleProblem.ROLE,
      )
    }
  })
})

describe('a name pasted with a line break after it', () => {
  it('is tidied, not turned away', () => {
    expect(
      person({ name: 'Chris T.\n', email: 'a@example.com', role: 'lead' }),
    ).toMatchObject({ name: 'Chris T.' })
  })
})

describe('what each role may do', () => {
  it('lets only the operator change who signs in', () => {
    expect(canManagePeople(StaffRole.OWNER)).toBe(true)
    expect(canManagePeople(StaffRole.ADMIN)).toBe(false)
    expect(canManagePeople(StaffRole.LEAD)).toBe(false)
  })

  it('shows the whole admin to the operator and admins, not to race leads', () => {
    expect(seesEverything(StaffRole.OWNER)).toBe(true)
    expect(seesEverything(StaffRole.ADMIN)).toBe(true)
    expect(seesEverything(StaffRole.LEAD)).toBe(false)
  })
})
