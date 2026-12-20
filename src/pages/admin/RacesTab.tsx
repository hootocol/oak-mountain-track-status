import { useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import {
  CLINIC_COACH,
  MAX_NAME,
  MakeupWords,
  RACE_POINT_CHOICES,
  RacePoints,
  RaceWords,
  USUAL_RACE,
  isMakeup,
  makeupNote,
  postponedToProblem,
  raceDetailsProblem,
  raceName,
  raceOff,
  raceTimesProblem,
} from '../../../shared/races'
import type { Race, RaceSetup } from '../../../shared/track'
import { RaceState, raceSetup } from '../../../shared/track'
import {
  addDays,
  clockWindow,
  formatTrackDate,
  isTrackDate,
  saturdaysIn,
  shiftClock,
} from '../../../shared/trackTime'
import { api } from '../../api'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { RaceMonth } from '../../components/RaceMonth'
import { Sheet } from '../../components/Sheet'
import { ClinicTag, DatePlate } from '../../components/UpcomingRaces'
import { useMonth } from '../../useMonth'
import { raceLine } from './raceLine'
import { RaceListWords } from './raceListWords'
import { Trouble } from './Trouble'
import { UsaBmxRaces } from './UsaBmxRaces'
import { useRacesToMakeUp } from './useRacesToMakeUp'
import { plural, type AdminTools, type Problem } from './tools'

/** How many races "Coming up" lists; the calendar has the rest. */
const COMING_UP = 3

/** The fees most races charge, a tap each; any other is typed. */
const FEES = [
  { fee: 0, label: 'Free' },
  { fee: 10, label: '$10' },
  { fee: 25, label: '$25' },
  { fee: 35, label: '$35' },
] as const

/** A race with no event name: a regular local race. */

/**
 * How long a clinic runs, a tap each, ending as practice starts; an hour
 * unless changed (user, 2026-12-15).
 */
const CLINIC_HOURS = [1, 2] as const
type ClinicHours = (typeof CLINIC_HOURS)[number]
const DEFAULT_CLINIC_HOURS: ClinicHours = 1

const hoursLabel = (hours: ClinicHours) =>
  hours === 1 ? '1 hour' : `${hours} hours`

/** The clinic's length if it ends as practice starts; null for other times. */
function clinicHoursOf(setup: RaceSetup): ClinicHours | null {
  const { clinic, practiceStart } = setup
  if (clinic === null) return DEFAULT_CLINIC_HOURS
  if (clinic.end !== practiceStart) return null
  return (
    CLINIC_HOURS.find(
      (hours) => shiftClock(clinic.start, hours * 60) === clinic.end,
    ) ?? null
  )
}

const DateProblem = {
  MISSING: 'Pick a date for the race.',
  PAST: 'That date has passed. Pick one from today on.',
  taken: (date: string) =>
    `There's already a race on ${formatTrackDate(date)}. Tap it on the calendar to change it.`,
  makeupTaken: (date: string) =>
    `There's already a race on ${formatTrackDate(date)}. Pick another date for the makeup.`,
} as const

/** The race sheet open over the tab: a race on the schedule, or a new one. */
export type RaceSheetState =
  | { race: Race }
  | { newOn: string }
  /** Postponing a race: its makeup, set up like any race (user, 2026-12-15). */
  | { postpone: Race }

/** The first Saturday from today without a race. */
function openSaturday(today: string, taken: Set<string>): string {
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay()
  let date = addDays(today, (6 - weekday + 7) % 7)
  while (taken.has(date)) date = addDays(date, 7)
  return date
}

/** The race calendar, what's coming up, and one race at a time to change. */
export function RacesTab({
  tools,
  sheet,
  openSheet,
  closeSheet,
  problem,
}: {
  tools: AdminTools
  sheet: RaceSheetState | null
  openSheet: (sheet: RaceSheetState) => void
  closeSheet: () => void
  problem: Problem | null
}) {
  const { reply, today, busy, update, change, refuse, tell } = tools
  // Where the focus goes when the race a sheet was opened from is gone.
  const addButton = useRef<HTMLButtonElement>(null)
  const month = useMonth(today)
  const races = reply.races
  const taken = new Set(races.map((r) => r.date))
  const comingUp = races.filter((r) => r.date >= today).slice(0, COMING_UP)
  const toMakeUp = useRacesToMakeUp(races)
  const [showOwed, setShowOwed] = useState(false)
  const owing = showOwed && toMakeUp !== null && toMakeUp.length > 0
  const shown = owing ? toMakeUp : comingUp
  // New races start from the times of the next race on the schedule, or the
  // usual ones when there's none.
  const usual: RaceSetup = {
    practiceStart: races[0]?.practiceStart ?? USUAL_RACE.practiceStart,
    practiceEnd: races[0]?.practiceEnd ?? USUAL_RACE.practiceEnd,
    clinic: null,
    name: null,
    fee: null,
    points: RacePoints.SINGLE,
  }
  const setRaces = (next: Race[]) => update((r) => ({ ...r, races: next }))

  const schedule = async (dates: string[], done: string, setup: RaceSetup) => {
    const problem =
      raceTimesProblem(setup.practiceStart, setup.practiceEnd, setup.clinic) ??
      raceDetailsProblem(setup.name, setup.fee)
    if (problem) return refuse(problem)
    return change(async () => {
      setRaces((await api.scheduleRaces(dates, setup)).races)
      return { text: done }
    })
  }

  const add = async (date: string, setup: RaceSetup) => {
    if (!isTrackDate(date)) return refuse(DateProblem.MISSING)
    if (date < today) return refuse(DateProblem.PAST)
    if (taken.has(date)) return refuse(DateProblem.taken(date))
    return schedule([date], `Added a race on ${formatTrackDate(date)}.`, setup)
  }

  const save = (race: Race, setup: RaceSetup) =>
    schedule(
      [race.date],
      `Saved the race on ${formatTrackDate(race.date)}.`,
      setup,
    )

  const remove = (race: Race) =>
    change(async () => {
      setRaces((await api.removeRace(race.date)).races)
      const day = formatTrackDate(race.date)
      return {
        text: `Removed the race on ${day}.`,
        // As it was: details, and whether it was on.
        undo: () =>
          void change(async () => {
            let back = (await api.scheduleRaces([race.date], raceSetup(race)))
              .races
            if (race.state !== RaceState.ON) {
              back = (
                await api.setRaceState(race.date, race.state, race.postponedTo)
              ).races
            }
            setRaces(back)
            return { text: `Put back the race on ${day}.` }
          }),
      }
    })

  /** Puts a race on, postponed or cancelled (D27). */
  const setState = (race: Race, state: RaceState): Promise<boolean> =>
    change(async () => {
      setRaces((await api.setRaceState(race.date, state, null)).races)
      const day = formatTrackDate(race.date)
      switch (state) {
        case RaceState.ON:
          return {
            text:
              race.postponedTo === null
                ? `The race on ${day} is back on.`
                : `The race on ${day} is back on. The makeup race on ${formatTrackDate(race.postponedTo)} is taken off.`,
          }
        case RaceState.CANCELLED:
          return {
            text: `Cancelled the race on ${day}.`,
            undo: () => void setState(race, RaceState.ON),
          }
        case RaceState.POSTPONED:
          // With no new date: one set before goes, and its makeup with it.
          return {
            text:
              race.postponedTo === null
                ? `Postponed the race on ${day}. Set the new date when it's known.`
                : `Postponed the race on ${day}, with no new date yet. The makeup race on ${formatTrackDate(race.postponedTo)} is taken off.`,
          }
      }
    })

  /**
   * Postpones a race to a date, with its makeup's details (times, clinic and
   * the rest) as set in the makeup's sheet, or with no date yet (user,
   * 2026-12-15). The makeup's details never change the postponed race's.
   */
  const postpone = async (
    race: Race,
    date: string,
    setup: RaceSetup,
  ): Promise<boolean> => {
    if (date === '') return setState(race, RaceState.POSTPONED)
    // Its own makeup's date is fine: the makeup stays and takes the details.
    if (taken.has(date) && date !== race.postponedTo) {
      return refuse(DateProblem.makeupTaken(date))
    }
    const problem =
      postponedToProblem(race.date, date, today) ??
      raceTimesProblem(setup.practiceStart, setup.practiceEnd, setup.clinic) ??
      raceDetailsProblem(setup.name, setup.fee)
    if (problem) return refuse(problem)
    return change(async () => {
      // One request: the race and its makeup change together, or not at all.
      setRaces(
        (await api.setRaceState(race.date, RaceState.POSTPONED, date, setup))
          .races,
      )
      return {
        text: `Postponed the race on ${formatTrackDate(race.date)} to ${formatTrackDate(date)}.`,
      }
    })
  }

  const monthName = month.title.split(' ')[0]
  const addSaturdays = () => {
    const left = saturdaysIn(month.year, month.month).filter((d) => d >= today)
    const dates = left.filter((d) => !taken.has(d))
    if (left.length === 0) return tell(`No Saturdays left in ${monthName}.`)
    if (dates.length === 0) {
      return tell(`Every Saturday left in ${monthName} already has a race.`)
    }
    void schedule(
      dates,
      `Added ${plural(dates.length, 'race')} in ${monthName}.`,
      usual,
    )
  }

  /** Runs a change from the sheet, closing it if it worked. */
  const fromSheet = async (work: Promise<boolean>) => {
    if (await work) closeSheet()
  }

  return (
    <>
      <h1 className="sr-only">Races</h1>
      <div className="admin-card">
        <RaceMonth
          month={month}
          races={races}
          today={today}
          busy={busy}
          onOpen={(race) => openSheet({ race })}
          onAdd={(date) => openSheet({ newOn: date })}
        />
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={addSaturdays}
        >
          Add a race every Saturday left in {monthName}
        </button>
      </div>

      <section className="coming-up" aria-labelledby="coming-up">
        <div className="coming-up__head">
          <h2 id="coming-up" className="admin-heading">
            {owing ? RaceListWords.TO_MAKE_UP : RaceListWords.COMING_UP}
          </h2>
          {/* Only while a race waits for its makeup (user, 2026-12-15). */}
          {toMakeUp && toMakeUp.length > 0 && (
            <div
              className="toggle"
              role="group"
              aria-label={RaceListWords.SHOW}
            >
              <button
                type="button"
                aria-pressed={!owing}
                onClick={() => setShowOwed(false)}
              >
                {RaceListWords.COMING_UP}
              </button>
              <button
                type="button"
                aria-pressed={owing}
                onClick={() => setShowOwed(true)}
              >
                {RaceListWords.toMakeUp(toMakeUp.length)}
              </button>
            </div>
          )}
        </div>
        {shown.length === 0 ? (
          <p className="muted">No races coming up.</p>
        ) : (
          <ul className="coming-up__races" aria-labelledby="coming-up">
            {shown.map((race) => (
              <li key={race.date}>
                <button
                  type="button"
                  className="coming-up__race"
                  disabled={busy}
                  onClick={() => openSheet({ race })}
                >
                  <DatePlate
                    date={race.date}
                    month
                    postponed={race.state === RaceState.POSTPONED}
                  />
                  <span className="coming-up__what">
                    <span className="coming-up__title">
                      {raceName(race) ?? formatTrackDate(race.date)}
                      {race.clinic && <ClinicTag />}
                    </span>
                    {raceName(race) && (
                      <span className="sr-only">
                        {formatTrackDate(race.date)}
                      </span>
                    )}
                    <span
                      className={`coming-up__line${raceOff(race) ? ' race-off' : ''}`}
                    >
                      {raceOff(race) ?? raceLine(race)}
                    </span>
                    {isMakeup(race) && (
                      <span className="coming-up__line">
                        {makeupNote(race)}
                      </span>
                    )}
                  </span>
                  <span className="coming-up__open" aria-hidden="true">
                    ›
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <UsaBmxRaces races={races} />

      <button
        ref={addButton}
        type="button"
        className="fab"
        disabled={busy}
        onClick={() => openSheet({ newOn: openSaturday(today, taken) })}
      >
        <span aria-hidden="true">+</span> Add a race
      </button>

      {sheet &&
        ('race' in sheet ? (
          <RaceSheet
            key={sheet.race.date}
            heading={raceName(sheet.race) ?? RaceWords.LOCAL}
            subheading={formatTrackDate(sheet.race.date)}
            badge={
              <DatePlate
                date={sheet.race.date}
                month
                postponed={sheet.race.state === RaceState.POSTPONED}
              />
            }
            start={raceSetup(sheet.race)}
            busy={busy}
            problem={problem}
            returnFocus={addButton}
            onClose={closeSheet}
            onSave={(_, setup) => void fromSheet(save(sheet.race, setup))}
            onRemove={() => void fromSheet(remove(sheet.race))}
            race={sheet.race}
            onSetState={(state) => void fromSheet(setState(sheet.race, state))}
            onPostpone={() => openSheet({ postpone: sheet.race })}
          />
        ) : 'postpone' in sheet ? (
          <RaceSheet
            key={`postpone-${sheet.postpone.date}`}
            heading={MakeupWords.RACE}
            subheading={`For the race on ${formatTrackDate(sheet.postpone.date)}`}
            newOn={sheet.postpone.postponedTo ?? ''}
            dateLabel={
              <span>
                New date{' '}
                <span className="race-form__hint">
                  (empty if not known yet)
                </span>
              </span>
            }
            saveLabel={
              sheet.postpone.state === RaceState.POSTPONED
                ? 'Set the new date'
                : 'Postpone the race'
            }
            // After the race and after today, as the API needs.
            today={addDays(
              sheet.postpone.date > today ? sheet.postpone.date : today,
              1,
            )}
            // A makeup already set keeps its own details when it moves.
            start={raceSetup(
              races.find((r) => r.makeupFor === sheet.postpone.date) ??
                sheet.postpone,
            )}
            busy={busy}
            problem={problem}
            returnFocus={addButton}
            onClose={closeSheet}
            onSave={(date, setup) =>
              void fromSheet(postpone(sheet.postpone, date, setup))
            }
          />
        ) : (
          <RaceSheet
            key={`new-${sheet.newOn}`}
            heading="New race"
            newOn={sheet.newOn}
            today={today}
            start={usual}
            busy={busy}
            problem={problem}
            returnFocus={addButton}
            onClose={closeSheet}
            onSave={(date, setup) => void fromSheet(add(date, setup))}
          />
        ))}
    </>
  )
}

/** Everything about one race, to change in one place. */
function RaceSheet({
  heading,
  subheading,
  badge,
  newOn,
  today,
  start: setup,
  busy,
  problem,
  returnFocus,
  onClose,
  onSave,
  onRemove,
  race,
  onSetState,
  onPostpone,
  dateLabel = 'Date',
  saveLabel,
}: {
  heading: string
  subheading?: string
  badge?: ReactNode
  /**
   * For a new race or a makeup, the date it starts on (empty for none yet);
   * the operator can change it.
   */
  newOn?: string
  today?: string
  start: RaceSetup
  busy: boolean
  problem: Problem | null
  returnFocus: RefObject<HTMLElement | null>
  onClose: () => void
  onSave: (date: string, setup: RaceSetup) => void
  onRemove?: () => void
  /** A race already on the schedule, to postpone or cancel. */
  race?: Race
  onSetState?: (state: RaceState) => void
  /** Opens the makeup's sheet, where the race is postponed. */
  onPostpone?: () => void
  dateLabel?: ReactNode
  /** The main button's words; "Add the race" or "Save" by default. */
  saveLabel?: string
}) {
  const id = useId()
  const [date, setDate] = useState(newOn ?? '')
  const [start, setStart] = useState(setup.practiceStart)
  const [end, setEnd] = useState(setup.practiceEnd)
  const [hasClinic, setHasClinic] = useState(setup.clinic !== null)
  // Null: a saved clinic at other times, kept until a length is picked.
  const [clinicHours, setClinicHours] = useState(clinicHoursOf(setup))
  const [eventName, setEventName] = useState(setup.name ?? '')
  const [askingRemove, setAskingRemove] = useState(false)
  const removeButton = useRef<HTMLButtonElement>(null)
  const [fee, setFee] = useState(setup.fee === null ? '' : String(setup.fee))
  const [points, setPoints] = useState(setup.points)
  // A fee none of the chips is: typed in.
  const [other, setOther] = useState(
    setup.fee !== null && !FEES.some((choice) => choice.fee === setup.fee),
  )

  const clinic =
    clinicHours === null
      ? setup.clinic
      : start === ''
        ? { start: '', end: '' }
        : { start: shiftClock(start, -clinicHours * 60), end: start }

  // Empty name: a regular local race. Empty fee: not set. The check before
  // saving refuses a fee that isn't whole dollars.
  const changed: RaceSetup = {
    practiceStart: start,
    practiceEnd: end,
    clinic: hasClinic ? clinic : null,
    name: eventName.trim() === '' ? null : eventName.trim(),
    fee: fee.trim() === '' ? null : Number(fee.trim()),
    points,
  }

  return (
    <Sheet
      heading={heading}
      subheading={subheading}
      badge={badge}
      returnFocus={returnFocus}
      onClose={onClose}
    >
      {problem && <Trouble problem={problem} />}
      {race && isMakeup(race) && (
        <p className="admin-card__note">{makeupNote(race)}</p>
      )}
      <div className="race-form">
        {newOn !== undefined && (
          <label className="race-form__wide">
            {dateLabel}
            <input
              type="date"
              value={date}
              min={today}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
        )}
        <label className="race-form__wide">
          <span>
            Race name{' '}
            <span className="race-form__hint">(empty for a local race)</span>
          </span>
          <input
            type="text"
            value={eventName}
            maxLength={MAX_NAME}
            onChange={(e) => setEventName(e.target.value)}
          />
        </label>

        <fieldset className="times race-form__wide">
          <legend className="times__heading">Practice & registration</legend>
          <label>
            Starts
            <input
              type="time"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            Ends
            <input
              type="time"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
        </fieldset>

        <fieldset className="fees race-form__wide">
          <legend className="times__heading">Entry fee</legend>
          <div className="fees__chips">
            {FEES.map((choice) => {
              const chosen = !other && fee.trim() === String(choice.fee)
              return (
                <button
                  key={choice.fee}
                  type="button"
                  className="fee-chip"
                  aria-pressed={chosen}
                  onClick={() => {
                    setOther(false)
                    // Tapping the chosen fee again leaves it unset.
                    setFee(chosen ? '' : String(choice.fee))
                  }}
                >
                  {choice.label}
                </button>
              )
            })}
            <button
              type="button"
              className="fee-chip"
              aria-pressed={other}
              onClick={() => {
                // Closing Other keeps a fee only if its chip shows it.
                if (other && !FEES.some((c) => String(c.fee) === fee.trim())) {
                  setFee('')
                }
                setOther(!other)
              }}
            >
              Other…
            </button>
          </div>
          {other && (
            <div className="fees__amount">
              <label>
                Amount ($)
                {/* Text, not a number field: a typo there would read as empty
                    and quietly clear the fee; here the check refuses it. */}
                <input
                  type="text"
                  inputMode="numeric"
                  value={fee}
                  aria-describedby={`${id}-fee-hint`}
                  onChange={(e) => setFee(e.target.value)}
                />
              </label>
              <small id={`${id}-fee-hint`} className="race-form__hint">
                Whole dollars; 0 for free entry. Leave empty if not set.
              </small>
            </div>
          )}
        </fieldset>

        <fieldset role="radiogroup" className="fees race-form__wide">
          <legend className="times__heading">Points</legend>
          <div className="fees__chips">
            {RACE_POINT_CHOICES.map((choice) => (
              <button
                key={choice.points}
                type="button"
                role="radio"
                className="fee-chip"
                aria-checked={points === choice.points}
                onClick={() => setPoints(choice.points)}
              >
                {choice.short}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="race-form__wide">
          <button
            type="button"
            role="switch"
            className="switch-row"
            aria-checked={hasClinic}
            aria-labelledby={`${id}-clinic`}
            aria-describedby={`${id}-clinic-about`}
            onClick={() => setHasClinic(!hasClinic)}
          >
            <span className="switch-row__text">
              <span id={`${id}-clinic`} className="switch-row__title">
                Free clinic first
              </span>
              <span id={`${id}-clinic-about`} className="race-form__hint">
                {CLINIC_COACH}, ends when practice starts
              </span>
            </span>
            <span className="switch-row__track" aria-hidden="true" />
          </button>
          {hasClinic && (
            <fieldset role="radiogroup" className="fees">
              <legend className="times__heading">Clinic length</legend>
              <div className="fees__chips">
                {CLINIC_HOURS.map((hours) => (
                  <button
                    key={hours}
                    type="button"
                    role="radio"
                    className="fee-chip"
                    aria-checked={clinicHours === hours}
                    onClick={() => setClinicHours(hours)}
                  >
                    {hoursLabel(hours)}
                  </button>
                ))}
              </div>
              {clinic && clinic.start !== '' && (
                <p className="race-form__hint">
                  {clockWindow(clinic.start, clinic.end)}
                </p>
              )}
            </fieldset>
          )}
        </div>
      </div>
      {race && onSetState && onPostpone && (
        <RaceStateControls
          race={race}
          busy={busy}
          onSetState={onSetState}
          onPostpone={onPostpone}
        />
      )}
      <div className="race-form__actions">
        <button
          type="button"
          className="button button--dark"
          disabled={busy}
          onClick={() => onSave(date, changed)}
        >
          {saveLabel ?? (newOn !== undefined ? 'Add the race' : 'Save')}
        </button>
        {/* Closes without saving, beside Save so nobody has to hunt for it;
            not "Cancel", which reads as cancelling the race (user,
            2026-12-15). */}
        <button
          type="button"
          className="button button--quiet"
          disabled={busy}
          onClick={onClose}
        >
          Don't save
        </button>
        {onRemove && (
          <button
            type="button"
            className="button button--danger"
            disabled={busy}
            ref={removeButton}
            onClick={() => setAskingRemove(true)}
          >
            Remove from schedule
          </button>
        )}
        {onRemove && race && askingRemove && (
          <ConfirmDialog
            title={AskWords.remove(race.date)}
            body={AskWords.REMOVE_WHAT}
            yes={AskWords.YES_REMOVE}
            no={AskWords.KEEP}
            onYes={() => {
              setAskingRemove(false)
              onRemove()
            }}
            onNo={() => setAskingRemove(false)}
            returnFocus={removeButton}
          />
        )}
      </div>
    </Sheet>
  )
}

/** What's asked before a race is cancelled or removed (user, 2026-12-15). */
const AskWords = {
  cancel: (date: string) => `Cancel the race on ${formatTrackDate(date)}?`,
  CANCEL_WHAT:
    "It stays on the schedule as cancelled, and riders who get race alerts are told. A cancelled race can't be made up.",
  YES_CANCEL: 'Yes, cancel it',
  remove: (date: string) => `Remove the race on ${formatTrackDate(date)}?`,
  REMOVE_WHAT:
    "It disappears as if it was never planned, and riders aren't told. To tell them, cancel it instead.",
  YES_REMOVE: 'Yes, remove it',
  KEEP: 'Keep it',
} as const

/**
 * Postpone or cancel a race, or put it back on (D27). Postponing opens the
 * makeup's own sheet; the rest take effect at once (cancelling once asked).
 */
function RaceStateControls({
  race,
  busy,
  onSetState,
  onPostpone,
}: {
  race: Race
  busy: boolean
  onSetState: (state: RaceState) => void
  onPostpone: () => void
}) {
  const id = useId()
  const off = raceOff(race)
  const [askingCancel, setAskingCancel] = useState(false)
  const cancelButton = useRef<HTMLButtonElement>(null)

  return (
    <section className="race-state" aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`} className="race-state__heading">
        Postponed or cancelled?
      </h3>
      {off && <p className="race-off">{off}</p>}
      <div className="race-state__actions">
        {race.state === RaceState.ON && (
          <button
            type="button"
            className="pill"
            disabled={busy}
            onClick={onPostpone}
          >
            Postpone…
          </button>
        )}
        {race.state === RaceState.POSTPONED && (
          <button
            type="button"
            className="pill"
            disabled={busy}
            onClick={onPostpone}
          >
            {race.postponedTo === null
              ? 'Set the new date…'
              : 'Change the new date…'}
          </button>
        )}
        {race.state !== RaceState.CANCELLED && (
          <button
            type="button"
            className="pill"
            disabled={busy}
            ref={cancelButton}
            onClick={() => setAskingCancel(true)}
          >
            Cancel the race
          </button>
        )}
        {askingCancel && (
          <ConfirmDialog
            title={AskWords.cancel(race.date)}
            body={AskWords.CANCEL_WHAT}
            yes={AskWords.YES_CANCEL}
            no={AskWords.KEEP}
            onYes={() => {
              setAskingCancel(false)
              onSetState(RaceState.CANCELLED)
            }}
            onNo={() => setAskingCancel(false)}
            returnFocus={cancelButton}
          />
        )}
        {race.state !== RaceState.ON && (
          <button
            type="button"
            className="pill"
            disabled={busy}
            onClick={() => onSetState(RaceState.ON)}
          >
            It's back on
          </button>
        )}
      </div>
    </section>
  )
}
