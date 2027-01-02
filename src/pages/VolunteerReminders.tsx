import { useState } from 'react'
import { SITE_APP } from '../../shared/adminApp'
import type { CrewSeason } from '../../shared/crew'
import { AlertsWords } from '../components/alertsWords'
import { GetTheApp } from '../components/GetTheApp'
import { AlertsMode, turnOffReminders, turnOnReminders } from '../pushAlerts'
import { VolunteerWords as W } from './volunteerWords'

/**
 * A volunteer's reminders, by the site's alerts (user, 2026-12-31: "Site
 * alerts"), once they're on the list: nothing before, so someone who scans
 * the QR code sees only the form (user, 2027-01-01). A button turns them on
 * or off for this phone; an iPhone outside the Home Screen app is shown how
 * to get the app, which finds the sign-up by itself (in step 3, or from the
 * box at the top of their page); a phone that can't get them says the race
 * lead will call instead.
 */
export function VolunteerReminders({
  season,
  onSeason,
  mode,
  onMode,
}: {
  season: CrewSeason
  onSeason: (season: CrewSeason) => void
  /** What this phone can do, from useRemindersMode. */
  mode: AlertsMode | null
  onMode: (mode: AlertsMode) => void
}) {
  const signedUp = season.mine !== null
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // On for this volunteer: they can always stop them, whatever the phone
  // can do now (its alerts blocked since, or the site's key not loading).
  const on = season.reminders
  const said = note && (
    <p className="volunteer__hint" role="status">
      {note}
    </p>
  )
  // On: Stop shows at once, without waiting to learn what the phone can do.
  if (mode === null && !on) return null
  if (!on && mode === AlertsMode.HIDDEN) {
    // Stopped on a phone that can't get them: say so, then nothing.
    return said ? (
      <section className="volunteer__reminders">{said}</section>
    ) : null
  }
  if (!signedUp) return null
  if (!on && mode === AlertsMode.INSTALL) {
    return (
      <section className="volunteer__reminders" aria-label={W.REMIND_ME}>
        <GetTheApp
          app={SITE_APP.title}
          lead={W.INSTALL}
          fallbackLead={W.INSTALL_WRITTEN}
          there={W.INSTALL_THERE}
          fallbackThere={W.INSTALL_ELSEWHERE_THERE}
          haveIt={W.HAVE_IT}
        />
        {said}
      </section>
    )
  }

  const turnOn = async () => {
    setBusy(true)
    setNote(null)
    try {
      const got = await turnOnReminders()
      if ('refused' in got) {
        onMode(got.refused.mode)
        setNote(got.refused.note ?? null)
      } else {
        onSeason(got.season)
        if (!got.season.reminders) setNote(W.REMINDERS_FAILED)
      }
    } catch {
      setNote(W.REMINDERS_FAILED)
    } finally {
      setBusy(false)
    }
  }

  const turnOff = async () => {
    setBusy(true)
    setNote(null)
    try {
      const got = await turnOffReminders()
      onSeason(got)
      setNote(got.reminders ? AlertsWords.FAILED : W.REMINDERS_OFF)
    } catch {
      setNote(AlertsWords.FAILED)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="volunteer__reminders" aria-label={W.REMIND_ME}>
      {!on && mode === AlertsMode.UNSUPPORTED && <p>{W.NO_REMINDERS_HERE}</p>}
      {!on && mode === AlertsMode.BLOCKED && <p>{W.REMINDERS_BLOCKED}</p>}
      {on && (
        <>
          <p className="volunteer__saved">{W.REMINDERS_ON}</p>
          <button
            type="button"
            className="button button--quiet"
            disabled={busy}
            onClick={() => void turnOff()}
          >
            {W.STOP_REMINDERS}
          </button>
        </>
      )}
      {!on && mode === AlertsMode.OFF && (
        <>
          <p className="volunteer__hint">{W.REMIND_WHY}</p>
          <button
            type="button"
            className="button button--plate"
            disabled={busy}
            onClick={() => void turnOn()}
          >
            {W.REMIND_ME}
          </button>
        </>
      )}
      {said}
    </section>
  )
}
