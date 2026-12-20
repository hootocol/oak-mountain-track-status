import { useEffect, useId, useState } from 'react'
import type { AdminCamera } from '../../../shared/cameras'
import {
  FenceReason,
  PAUSE_MAX_HOURS,
  PAUSE_MIN_HOURS,
  type AdminFence,
  type FenceSettings,
} from '../../../shared/fence'
import { api, messageOf } from '../../api'
import { AboutThis, AdminSection } from './AdminSection'
import { AdminSectionId } from './sectionKey'
import { FenceWords } from './fenceWords'
import { setFence, useFence } from './useFence'

/**
 * On or off now, and why, on every admin tab (D47; user, 2026-12-18): the
 * operator can't always look at a phone, so the page says it plainly.
 */
export function FenceStrip() {
  const fence = useFence()
  if (fence === null) return null
  const on = fence.state.isOn && fence.signedIn && fence.pickedCameras > 0
  return (
    <p
      role="status"
      aria-label={FenceWords.HEADING}
      className={`fence-strip fence-strip--${on ? 'on' : 'off'}`}
    >
      {FenceWords.line(fence)}
    </p>
  )
}

/**
 * The fence alert controls (D47): pause, resume, turn off and on, the
 * nightly span, and which cameras alert. Each camera's choice stays until
 * changed here: closing, opening and pauses never touch it.
 */
export function FenceAlerts() {
  const id = useId()
  const fence = useFence()
  const [cameras, setCameras] = useState<AdminCamera[] | null>(null)
  const [from, setFrom] = useState<string | null>(null)
  const [to, setTo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [testSent, setTestSent] = useState<string | null>(null)
  const [pauseHours, setPauseHours] = useState(PAUSE_MIN_HOURS)

  useEffect(() => {
    let live = true
    api
      .cameras()
      .then((account) => {
        if (live) setCameras(account.cameras)
      })
      .catch(() => {
        if (live) setCameras([])
      })
    return () => {
      live = false
    }
  }, [])

  /** One tap's work, with the card busy, and its problem (or null) shown. */
  const run = async <T,>(work: () => Promise<T | null>): Promise<T | null> => {
    setBusy(true)
    setProblem(null)
    setTestSent(null)
    try {
      return await work()
    } catch (error) {
      setProblem(messageOf(error))
      return null
    } finally {
      setBusy(false)
    }
  }

  const act = async (work: () => Promise<AdminFence>) => {
    const changed = await run(work)
    if (changed !== null) setFence(changed)
    return changed !== null
  }

  if (fence === null) return null
  const { settings, state } = fence
  const save = (change: Partial<FenceSettings>) =>
    act(() => api.saveFence(change))
  const start = from ?? settings.nightlyStart
  const end = to ?? settings.nightlyEnd

  const sendTest = async () => {
    const sent = await run(() => api.testFence())
    if (sent)
      setTestSent(
        FenceWords.testSent(sent.camera, sent.recordedAt, sent.phones),
      )
  }

  const pickCamera = async (camera: AdminCamera) => {
    const isFenceAlert = !camera.isFenceAlert
    const done = await act(() => api.setCameraFence(camera.id, isFenceAlert))
    if (done)
      setCameras(
        (all) =>
          all?.map((c) => (c.id === camera.id ? { ...c, isFenceAlert } : c)) ??
          null,
      )
  }

  return (
    <AdminSection
      id={AdminSectionId.FENCE_ALERTS}
      title={FenceWords.HEADING}
      summary={FenceWords.line(fence)}
      className="fence"
    >
      {!settings.isTurnedOff && (
        // One line: the hours on a slider and one button, which turns into
        // Unpause while paused (user, 2026-12-20).
        <div className="fence__pause">
          {state.reason === FenceReason.PAUSED ? (
            <button
              type="button"
              className="pill"
              disabled={busy}
              onClick={() => void save({ pausedUntil: null })}
            >
              {FenceWords.UNPAUSE}
            </button>
          ) : (
            <>
              <input
                type="range"
                min={PAUSE_MIN_HOURS}
                max={PAUSE_MAX_HOURS}
                step={1}
                value={pauseHours}
                aria-label={FenceWords.PAUSE_HOURS}
                aria-valuetext={FenceWords.hours(pauseHours)}
                disabled={busy}
                onChange={(event) => setPauseHours(Number(event.target.value))}
              />
              <button
                type="button"
                className="pill"
                disabled={busy}
                onClick={() => void act(() => api.pauseFence(pauseHours))}
              >
                {FenceWords.pause(pauseHours)}
              </button>
            </>
          )}
        </div>
      )}

      <div className="pills">
        {settings.isTurnedOff ? (
          <button
            type="button"
            className="pill"
            disabled={busy}
            onClick={() => void save({ isTurnedOff: false })}
          >
            {FenceWords.TURN_ON}
          </button>
        ) : (
          <button
            type="button"
            className="pill pill--quiet"
            disabled={busy}
            onClick={() => void save({ isTurnedOff: true })}
          >
            {FenceWords.TURN_OFF}
          </button>
        )}
      </div>
      {settings.isTurnedOff && (
        <p className="admin-card__note">{FenceWords.TURNED_OFF_ABOUT}</p>
      )}

      <button
        type="button"
        role="switch"
        className="switch-row"
        aria-checked={settings.isNightly}
        aria-labelledby={`${id}-nightly`}
        aria-describedby={`${id}-nightly-about`}
        disabled={busy}
        onClick={() => void save({ isNightly: !settings.isNightly })}
      >
        <span className="switch-row__text">
          <span id={`${id}-nightly`} className="switch-row__title">
            {FenceWords.NIGHTLY}
          </span>
          <span id={`${id}-nightly-about`} className="race-form__hint">
            {FenceWords.NIGHTLY_ABOUT}
          </span>
        </span>
        <span className="switch-row__track" aria-hidden="true" />
      </button>
      <form
        className="times"
        onSubmit={(event) => {
          event.preventDefault()
          void save({ nightlyStart: start, nightlyEnd: end }).then((done) => {
            if (done) {
              setFrom(null)
              setTo(null)
            }
          })
        }}
      >
        <label>
          {FenceWords.FROM}
          <input
            type="time"
            value={start}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label>
          {FenceWords.TO}
          <input
            type="time"
            value={end}
            onChange={(e) => setTo(e.target.value)}
          />
        </label>
        <button type="submit" className="button button--quiet" disabled={busy}>
          {FenceWords.SAVE_TIMES}
        </button>
      </form>

      <fieldset className="fence__cameras" aria-label={FenceWords.CAMERAS}>
        <legend className="times__heading">{FenceWords.CAMERAS}</legend>
        {cameras !== null && cameras.length === 0 && (
          <p className="admin-card__note">{FenceWords.NO_CAMERAS}</p>
        )}
        {cameras?.map((camera) => (
          <label key={camera.id} className="fence__camera">
            <input
              type="checkbox"
              checked={camera.isFenceAlert}
              disabled={busy}
              onChange={() => void pickCamera(camera)}
            />
            {camera.name}
          </label>
        ))}
      </fieldset>

      <button
        type="button"
        className="button button--quiet"
        disabled={busy}
        onClick={() => void sendTest()}
      >
        {FenceWords.TEST}
      </button>
      {testSent && (
        <p role="status" className="admin-card__note">
          {testSent}
        </p>
      )}

      {problem && (
        <p role="alert" className="admin-card__problem">
          {problem}
        </p>
      )}

      <AboutThis>
        <p>{FenceWords.ABOUT}</p>
        <p>{FenceWords.TEST_ABOUT}</p>
      </AboutThis>
    </AdminSection>
  )
}
