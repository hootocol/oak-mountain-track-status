import { useState } from 'react'
import {
  MAX_COACH,
  clinicKinds,
  clinicName,
  newClinic,
  sortedClinics,
} from '../../../shared/clinics'
import { ClinicKind, type Clinic } from '../../../shared/track'
import { clockWindow, formatClock, shiftClock } from '../../../shared/trackTime'

/** What each kind's add button says (user, 2026-12-31; D54). */
const ADD: Record<ClinicKind, string> = {
  [ClinicKind.CLINIC]: 'Add a clinic',
  [ClinicKind.STRIDER]: 'Add a strider clinic',
}

/** A saved clinic's line: who teaches it, if anyone is named, and when. */
const clinicAbout = (clinic: Clinic) => {
  const when = clockWindow(clinic.start, clinic.end)
  return clinic.coach === null ? when : `With ${clinic.coach}, ${when}`
}

/**
 * A race's clinics in its sheet, per the approved mockup: one line each with
 * Change, which opens its coach and times, then a button to add each kind
 * the race doesn't have yet. A new one starts the hour before practice.
 */
export function RaceClinics({
  clinics,
  practiceStart,
  onChange,
}: {
  clinics: Clinic[]
  practiceStart: string
  onChange: (clinics: Clinic[]) => void
}) {
  // A race has one of each kind at most, so its kind names the open one.
  const [open, setOpen] = useState<ClinicKind | null>(null)
  const has = new Set(clinicKinds(clinics))
  const toAdd = Object.values(ClinicKind).filter((kind) => !has.has(kind))
  const set = (kind: ClinicKind, changes: Partial<Clinic>) =>
    onChange(clinics.map((c) => (c.kind === kind ? { ...c, ...changes } : c)))
  const add = (kind: ClinicKind) => {
    const start = practiceStart === '' ? '' : shiftClock(practiceStart, -60)
    onChange(sortedClinics([...clinics, newClinic(kind, start, practiceStart)]))
    setOpen(kind)
  }
  return (
    <fieldset className="clinics race-form__wide">
      <legend className="times__heading">Clinics first</legend>
      {clinics.length > 0 && (
        <ul className="clinics__list">
          {sortedClinics(clinics).map((clinic) =>
            clinic.kind === open ? (
              <li key={clinic.kind}>
                <ClinicEditor
                  clinic={clinic}
                  practiceStart={practiceStart}
                  onChange={(changes) => set(clinic.kind, changes)}
                  onDone={() => setOpen(null)}
                  onRemove={() => {
                    onChange(clinics.filter((c) => c.kind !== clinic.kind))
                    setOpen(null)
                  }}
                />
              </li>
            ) : (
              <li key={clinic.kind} className="clinics__line">
                <span className="clinics__text">
                  <span className="clinics__name">{clinicName(clinic)}</span>
                  <span className="race-form__hint">{clinicAbout(clinic)}</span>
                </span>
                <button
                  type="button"
                  className="button button--quiet clinics__change"
                  onClick={() => setOpen(clinic.kind)}
                >
                  Change
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      {toAdd.length > 0 && (
        <div className="clinics__add">
          {toAdd.map((kind) => (
            <button
              key={kind}
              type="button"
              className="button"
              onClick={() => add(kind)}
            >
              {ADD[kind]}
            </button>
          ))}
        </div>
      )}
    </fieldset>
  )
}

/** One clinic, opened: its coach, its times, Done and Remove. */
function ClinicEditor({
  clinic,
  practiceStart,
  onChange,
  onDone,
  onRemove,
}: {
  clinic: Clinic
  practiceStart: string
  onChange: (changes: Partial<Clinic>) => void
  onDone: () => void
  onRemove: () => void
}) {
  return (
    <fieldset className="clinic-editor">
      <legend className="clinics__name">{clinicName(clinic)}</legend>
      <label>
        Coach
        <input
          type="text"
          value={clinic.coach ?? ''}
          maxLength={MAX_COACH}
          placeholder="Who's teaching, if you know"
          // Empty: no coach named.
          onChange={(e) =>
            onChange({
              coach: e.target.value.trim() === '' ? null : e.target.value,
            })
          }
        />
      </label>
      <div className="times">
        <label>
          Starts
          <input
            type="time"
            value={clinic.start}
            onChange={(e) => onChange({ start: e.target.value })}
          />
        </label>
        <label>
          Ends
          <input
            type="time"
            value={clinic.end}
            onChange={(e) => onChange({ end: e.target.value })}
          />
        </label>
      </div>
      {practiceStart !== '' && (
        <p className="race-form__hint">
          Ends by {formatClock(practiceStart)}, when practice & registration
          starts.
        </p>
      )}
      <div className="clinic-editor__actions">
        <button type="button" className="button button--dark" onClick={onDone}>
          Done
        </button>
        <button
          type="button"
          className="button button--danger"
          onClick={onRemove}
        >
          Remove this clinic
        </button>
      </div>
    </fieldset>
  )
}
