import { CLINIC_COACH } from './races'

/** Someone riders can call, as the Contact section shows them. */
export interface Person {
  name: string
  role: string
  /** On the round badge beside the name. */
  initials: string
  phone: string
  phoneLink: string
}

/** Who riders can call (D11). */
export const CONTACT = {
  name: 'Marshall Mooney',
  role: 'Track Operator',
  initials: 'MM',
  phone: '205-586-2863',
  phoneLink: 'tel:+12055862863',
  /** The Oak Mountain BMX Track Facebook page, once the operator sends it. */
  facebook: null as string | null,
}

/** The track's clinic coach (user, 2026-12-17: she asked to be on the site). */
export const COACH: Person = {
  name: CLINIC_COACH,
  role: 'Clinic Coach',
  initials: 'D',
  phone: '205-965-0009',
  phoneLink: 'tel:+12059650009',
}

/** Everyone in the Contact section, the operator first. */
export const PEOPLE: readonly Person[] = [CONTACT, COACH]
