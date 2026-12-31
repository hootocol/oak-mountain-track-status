import { ClinicKind, type Clinic, type Race } from './track'
import { isClockTime } from './trackTime'

/** Who runs the free clinics (D19), and who a new one starts with (D54). */
export const CLINIC_COACH = 'Coach Donna'

/** Most letters in a coach's name: "Coach Donna" fits it many times. */
export const MAX_COACH = 40

/**
 * Each kind of clinic (user, 2026-12-31; D54), in the order the schedule
 * names them: what it's called after "Free", and who a new one starts with.
 * Coach Donna doesn't necessarily teach the strider clinics.
 */
const KINDS: Record<
  ClinicKind,
  { called: string; tag: string; coach: string | null }
> = {
  [ClinicKind.CLINIC]: {
    called: 'clinic',
    tag: 'Free clinic',
    coach: CLINIC_COACH,
  },
  [ClinicKind.STRIDER]: {
    called: 'strider clinic',
    tag: 'Strider clinic',
    coach: null,
  },
}
const KIND_ORDER = Object.values(ClinicKind)

export const isClinicKind = (value: unknown): value is ClinicKind =>
  KIND_ORDER.includes(value as ClinicKind)

/** Whether a race has a clinic before it, of either kind. */
export const hasClinics = (race: Pick<Race, 'clinics'>) =>
  race.clinics.length > 0

/** A new clinic of `kind`, from `start` to `end`, with its usual coach. */
export const newClinic = (
  kind: ClinicKind,
  start: string,
  end: string,
): Clinic => ({ kind, start, end, coach: KINDS[kind].coach })

/** `'Free strider clinic'`: what it's called, with no room for the coach. */
export const clinicName = ({ kind }: Pick<Clinic, 'kind'>) =>
  `Free ${KINDS[kind].called}`

/** A race day's clinics, short: one's name, or `'Free clinics'`. */
export const clinicsName = (clinics: readonly Clinic[]) =>
  clinics.length === 1 ? clinicName(clinics[0]) : 'Free clinics'

/** `'Free clinic with Coach Donna'`; `'Free strider clinic'` with none named. */
export const clinicTitle = (clinic: Clinic) =>
  clinic.coach === null
    ? clinicName(clinic)
    : `${clinicName(clinic)} with ${clinic.coach}`

/** A kind's tag on a race in a list: `'Strider clinic'`. */
export const clinicTag = (kind: ClinicKind) => KINDS[kind].tag

/** `'Free clinic and strider clinic'`; empty for none. */
export function clinicsPhrase(clinics: readonly Clinic[]): string {
  const called = clinicKinds(clinics).map((kind) => KINDS[kind].called)
  return called.length === 0 ? '' : `Free ${called.join(' and ')}`
}

/** The kinds of clinic a race day has, a clinic first. */
export function clinicKinds(clinics: readonly Clinic[]): ClinicKind[] {
  const kinds = new Set(clinics.map((clinic) => clinic.kind))
  return KIND_ORDER.filter((kind) => kinds.has(kind))
}

/**
 * A race's clinics as kept, from ones `clinicsProblem` passed: only their
 * own fields, the coach trimmed, in order.
 */
export const cleanClinics = (clinics: readonly Clinic[]): Clinic[] =>
  sortedClinics(
    clinics.map(({ kind, start, end, coach }) => ({
      kind,
      start,
      end,
      coach: coach === null ? null : coach.trim(),
    })),
  )

/** A race day's clinics in order: by start, then by kind. */
export const sortedClinics = (clinics: readonly Clinic[]): Clinic[] =>
  [...clinics].sort(
    (a, b) =>
      a.start.localeCompare(b.start) ||
      KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind),
  )

export const ClinicProblem = {
  LIST: 'Send the clinics as a list.',
  KIND: 'Add a clinic or a strider clinic, one of each at most.',
  TIME: "Enter each clinic's start and end.",
  ORDER: 'Each clinic has to start before it ends.',
  BEFORE: 'Each clinic has to end by the time practice & registration starts.',
  COACH: `Give the coach a name of ${MAX_COACH} letters at most, or leave it empty.`,
} as const
export type ClinicProblem = (typeof ClinicProblem)[keyof typeof ClinicProblem]

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isCoach = (value: unknown) =>
  value === null ||
  (typeof value === 'string' &&
    value.trim() !== '' &&
    value.trim().length <= MAX_COACH)

/**
 * What's wrong with a race's clinics, as sent, if anything: each ends by
 * `practiceStart`, and there's one of each kind at most (none when
 * missing). Clinics may overlap.
 */
export function clinicsProblem(
  clinics: unknown,
  practiceStart: string,
): ClinicProblem | null {
  if (clinics === undefined) return null
  if (!Array.isArray(clinics) || !clinics.every(isRecord)) {
    return ClinicProblem.LIST
  }
  const kinds = new Set<unknown>()
  for (const { kind, start, end, coach } of clinics) {
    if (!isClinicKind(kind) || kinds.has(kind)) return ClinicProblem.KIND
    kinds.add(kind)
    if (!isClockTime(start) || !isClockTime(end)) return ClinicProblem.TIME
    // `HH:MM` strings order the same way the times do.
    if (start >= end) return ClinicProblem.ORDER
    if (end > practiceStart) return ClinicProblem.BEFORE
    if (!isCoach(coach)) return ClinicProblem.COACH
  }
  return null
}
