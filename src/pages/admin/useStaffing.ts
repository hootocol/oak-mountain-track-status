import { useEffect, useRef, useState } from 'react'
import {
  JOB_NAMES,
  type CrewMember,
  type Crews,
  type Job,
  type LeadCrew,
  type ListedVolunteer,
  type RaceLeads,
  type VolunteerDetails,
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

/**
 * What was said last, and what about: a race's date, or a volunteer
 * (`aboutVolunteer`) or the list (`ABOUT_LIST`), so another doesn't show it.
 */
interface Said {
  about: string
  text: string
  /** A problem, shown as an alert, rather than what was done. */
  failed: boolean
}

export type Staffing = ReturnType<typeof useStaffing>

/** What's said about one volunteer, in their sheet. */
export const aboutVolunteer = (id: number) => `volunteer-${id}`
/** What's said about their details, beside Save. */
export const aboutDetails = (id: number) => `${aboutVolunteer(id)}-details`
/** What's said about taking them off the list, beside its button. */
export const aboutRemoving = (id: number) => `${aboutVolunteer(id)}-off`
/**
 * All that may be said about one volunteer, for the list to say once their
 * sheet has closed, as when they're gone from it.
 */
export const aboutAll = (id: number) => [
  aboutVolunteer(id),
  aboutDetails(id),
  aboutRemoving(id),
]
/** What's said about a race's Could help, as one put on it. */
export const aboutHelping = (date: string) => `${date}-help`

const byDate = (crews: Crews) =>
  new Map(crews.races.map((race) => [race.date, race]))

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
  // Counts changes to volunteers and their races, for New volunteers to
  // load again, as it shows each one's races.
  const [edits, setEdits] = useState(0)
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
          crews: byDate(crews),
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

  /** Runs a change, saying what it did or what went wrong, `about` it. */
  const change = async (about: string, work: () => Promise<string>) => {
    setBusy(true)
    setSaid(null)
    changes.current += 1
    try {
      setSaid({ about, text: await work(), failed: false })
    } catch (caught) {
      setSaid({ about, text: messageOf(caught), failed: true })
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
    /** How many changes to volunteers were made here. */
    edits,
    /** What was last said `about` a race's date, or a volunteer, if anything. */
    saidFor: (about: string) => (said?.about === about ? said : null),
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
        setLoaded((now) => now && { ...now, crews: byDate({ races }) })
        const name = fullName(member)
        if (job === null) return W.saved(name, null)
        return replacing
          ? W.replaced(name, JOB_NAMES[job], fullName(replacing))
          : W.saved(name, JOB_NAMES[job])
      }),
    /**
     * Puts volunteer `id` on the race on `date` (`on`), or takes them off
     * it, saying `done` `about` the race or the volunteer (user,
     * 2027-01-01: "Put on or take off a race").
     */
    placeOnRace: (
      about: string,
      date: string,
      id: number,
      on: boolean,
      done: string,
    ) =>
      change(about, async () => {
        const crews = await (on
          ? api.putOnCrew(date, id)
          : api.takeOffCrew(date, id))
        setLoaded((now) => now && { ...now, crews: byDate(crews) })
        // The lists' races for them change too.
        setEdits((n) => n + 1)
        reload()
        return done
      }),
    /** Fixes volunteer `id`'s details, which their crews show too. */
    saveVolunteer: (id: number, details: VolunteerDetails, done: string) =>
      change(aboutDetails(id), async () => {
        const { volunteers } = await api.saveVolunteer(id, details)
        setLoaded((now) => now && { ...now, volunteers })
        setEdits((n) => n + 1)
        reload()
        return done
      }),
    /** Takes volunteer `id` off the list, and so off every race. */
    removeVolunteer: (id: number, done: string) =>
      change(aboutRemoving(id), async () => {
        const { volunteers } = await api.removeVolunteer(id)
        setLoaded((now) => now && { ...now, volunteers })
        setEdits((n) => n + 1)
        reload()
        return done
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
