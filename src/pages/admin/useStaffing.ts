import { useEffect, useRef, useState } from 'react'
import {
  JOB_NAMES,
  type CrewMember,
  type Job,
  type LeadCrew,
  type ListedVolunteer,
  type RaceLeads,
} from '../../../shared/crew'
import { formatTrackDate } from '../../../shared/trackTime'
import { ApiError, api, messageOf } from '../../api'
import { StaffingWords as W, fullName } from './staffingWords'

/** Every race's crew and lead, and the volunteer list, as staff see them. */
interface Loaded {
  crews: Map<string, LeadCrew>
  leads: RaceLeads
  volunteers: ListedVolunteer[]
}

/** What was said last, and about which race, so another race doesn't show it. */
interface Said {
  date: string
  text: string
  /** A problem, shown as an alert, rather than what was done. */
  failed: boolean
}

export type Staffing = ReturnType<typeof useStaffing>

/**
 * The races' staffing, for the race sheets and the lists that open them
 * (PLAN D59): loaded together, and loaded again whenever `reload` is
 * called, as after a new volunteer is approved or denied. A load that
 * fails leaves nothing up, never a crew that may be out of date. A change
 * that fails loads them again, as the crew may have changed under it, and
 * a load begun before a change ended is read again rather than put up over
 * it.
 */
export function useStaffing() {
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [said, setSaid] = useState<Said | null>(null)
  const [busy, setBusy] = useState(false)
  const [loads, setLoads] = useState(0)
  // Counts each change's start and end, so a load can tell one overlapped it.
  const changes = useRef(0)
  const reload = () => setLoads((n) => n + 1)

  useEffect(() => {
    let live = true
    const from = changes.current
    Promise.all([api.crews(), api.raceLeads(), api.volunteerList()]).then(
      ([crews, leads, list]) => {
        if (!live) return
        if (changes.current !== from) return reload()
        setLoaded({
          crews: new Map(crews.races.map((race) => [race.date, race])),
          leads,
          volunteers: list.volunteers,
        })
        setError(null)
      },
      () => {
        if (!live) return
        setLoaded(null)
        setError(W.LOAD_FAILED)
      },
    )
    return () => {
      live = false
    }
  }, [loads])

  /** Runs a change to one race, saying what it did or what went wrong. */
  const change = async (date: string, work: () => Promise<string>) => {
    setBusy(true)
    setSaid(null)
    changes.current += 1
    try {
      setSaid({ date, text: await work(), failed: false })
    } catch (caught) {
      setSaid({ date, text: messageOf(caught), failed: true })
      // The crew may have changed under it, as when someone was denied.
      reload()
    } finally {
      // So a load begun while it was being made is read again, too.
      changes.current += 1
      setBusy(false)
    }
  }

  return {
    loaded,
    error,
    busy,
    /** What was last said about the race on `date`, if anything. */
    saidFor: (date: string) => (said?.date === date ? said : null),
    reload,
    /** Loads them again for a race's sheet, opened afresh, saying nothing old. */
    refresh: () => {
      setSaid(null)
      reload()
    },
    /**
     * Gives `member` a position, or none (`null`), on the race on `date`,
     * taking it first from `replacing`, the one who has it now, if anyone.
     */
    giveJob: (
      date: string,
      member: CrewMember,
      job: Job | null,
      replacing?: CrewMember,
    ) =>
      change(date, async () => {
        if (replacing) await api.setCrewJob(date, replacing.id, null)
        const { races } = await api
          .setCrewJob(date, member.id, job)
          .catch((caught: unknown) => {
            if (!replacing || job === null) throw caught
            throw new ApiError(
              W.notReplaced(
                fullName(replacing),
                JOB_NAMES[job],
                fullName(member),
                messageOf(caught),
              ),
            )
          })
        setLoaded(
          (now) =>
            now && {
              ...now,
              crews: new Map(races.map((race) => [race.date, race])),
            },
        )
        const name = fullName(member)
        if (job === null) return W.saved(name, null)
        return replacing
          ? W.replaced(name, JOB_NAMES[job], fullName(replacing))
          : W.saved(name, JOB_NAMES[job])
      }),
    /** Sets the lead of the race on `date`, or none (`null`). */
    setLead: (date: string, leadId: number | null) =>
      change(date, async () => {
        const leads = await api.setRaceLead(date, leadId)
        setLoaded((now) => now && { ...now, leads })
        // The crews carry the lead's name: read them again.
        reload()
        const name =
          leads.leads.find((lead) => lead.id === leadId)?.name ?? null
        return W.leadSaved(formatTrackDate(date), name)
      }),
  }
}
