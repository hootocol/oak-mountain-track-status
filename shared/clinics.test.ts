import { describe, expect, it } from 'vitest'
import {
  CLINIC_COACH,
  ClinicProblem,
  MAX_COACH,
  cleanClinics,
  clinicTag,
  clinicTitle,
  clinicsPhrase,
  clinicsProblem,
  newClinic,
  sortedClinics,
} from './clinics'
import { ClinicKind } from './track'

const { CLINIC, STRIDER } = ClinicKind
const donna = newClinic(CLINIC, '11:00', '12:00')
const strider = newClinic(STRIDER, '10:30', '11:00')

describe('clinic types (user, 2026-12-31; D54)', () => {
  it('starts a clinic with Coach Donna, a strider clinic with no coach', () => {
    expect(donna).toEqual({
      kind: CLINIC,
      start: '11:00',
      end: '12:00',
      coach: CLINIC_COACH,
    })
    expect(strider.coach).toBeNull()
  })

  it('names each, with its coach when there is one', () => {
    expect(clinicTitle(donna)).toBe('Free clinic with Coach Donna')
    expect(clinicTitle(strider)).toBe('Free strider clinic')
    expect(clinicTitle({ ...strider, coach: 'Coach Sam' })).toBe(
      'Free strider clinic with Coach Sam',
    )
    expect(clinicTag(CLINIC)).toBe('Free clinic')
    expect(clinicTag(STRIDER)).toBe('Strider clinic')
  })

  it('says a race day’s clinics in a phrase, as the schedule’s band does', () => {
    expect(clinicsPhrase([donna])).toBe('Free clinic')
    expect(clinicsPhrase([strider])).toBe('Free strider clinic')
    expect(clinicsPhrase([strider, donna])).toBe(
      'Free clinic and strider clinic',
    )
    expect(clinicsPhrase([])).toBe('')
  })

  it('orders them by start, then a clinic before a strider clinic', () => {
    const same = newClinic(STRIDER, '11:00', '11:30')
    expect(sortedClinics([same, donna, strider])).toEqual([
      strider,
      donna,
      same,
    ])
  })
})

describe("a race's clinics, as kept", () => {
  it('keeps only their own fields, the coach trimmed, earliest first', () => {
    const sent = { ...donna, coach: '  Coach Donna ', extra: 'x' }
    expect(cleanClinics([sent, strider])).toEqual([strider, donna])
  })
})

describe("a race's clinics, as sent", () => {
  const check = (clinics: unknown) => clinicsProblem(clinics, '12:00')

  it('takes none, one, or one of each that may overlap', () => {
    expect(check([])).toBeNull()
    expect(check(undefined)).toBeNull()
    expect(check([donna])).toBeNull()
    expect(check([donna, newClinic(STRIDER, '11:30', '12:00')])).toBeNull()
    expect(check([{ ...strider, coach: 'x'.repeat(MAX_COACH) }])).toBeNull()
  })

  it('ends each by the time practice & registration starts', () => {
    expect(check([newClinic(CLINIC, '11:00', '12:15')])).toBe(
      ClinicProblem.BEFORE,
    )
  })

  it('needs times, in order', () => {
    expect(check([{ ...donna, start: '' }])).toBe(ClinicProblem.TIME)
    expect(check([{ ...donna, end: '11:00' }])).toBe(ClinicProblem.ORDER)
  })

  it('takes one of each kind at most', () => {
    expect(check([donna, newClinic(CLINIC, '10:00', '11:00')])).toBe(
      ClinicProblem.KIND,
    )
    expect(check([{ ...donna, kind: 'lesson' }])).toBe(ClinicProblem.KIND)
  })

  it("takes a coach's name, or none", () => {
    expect(check([{ ...strider, coach: 'x'.repeat(MAX_COACH + 1) }])).toBe(
      ClinicProblem.COACH,
    )
    expect(check([{ ...strider, coach: '  ' }])).toBe(ClinicProblem.COACH)
    expect(check([{ ...strider, coach: 7 }])).toBe(ClinicProblem.COACH)
    expect(check([{ ...strider, coach: undefined }])).toBe(ClinicProblem.COACH)
  })

  it('needs a list of clinics', () => {
    expect(check(donna)).toBe(ClinicProblem.LIST)
    expect(check(null)).toBe(ClinicProblem.LIST)
    expect(check(['x'])).toBe(ClinicProblem.LIST)
  })
})
