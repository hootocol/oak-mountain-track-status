import {
  NEW_VOLUNTEERS_PATH,
  CREWS_PATH,
  RACE_LEADS_PATH,
  Review,
  VOLUNTEERS_PATH,
  VOLUNTEER_LIST_PATH,
  CrewProblem,
  CrewAnswer,
  CrewJobProblem,
  crewLevel,
  type CrewMember,
  type LeadCrew,
  type ListedVolunteer,
  type NewVolunteer,
  type Crews,
  type Job,
  type RaceLeads,
} from '../../shared/crew'
import { CAMERAS_PATH, type TrackPhoto } from '../../shared/cameras'
import { ACTIVITY_PATH, activityDays } from '../../shared/activity'
import { AdminPath, ApiPath } from '../../shared/apiPaths'
import { ADMIN_FENCE_PATH, type AdminFence } from '../../shared/fence'
import { Method } from '../../shared/http'
import {
  ACCURACY_PATH,
  type AccuracyReply,
} from '../../shared/forecastAccuracy'
import { vi } from 'vitest'
import { PushPath, PushProblem } from '../../shared/alerts'
import type { Closure } from '../../shared/closures'
import {
  MIN_SEARCH_LETTERS,
  nameMatches,
  searchLetters,
  searchWords,
  type RiderPoints,
} from '../../shared/riderPoints'
import { OutlookPath, type PlannedDay } from '../../shared/outlook'
import { RAIN_MEMORY_PATH } from '../../shared/rainMemory'
import { RacePoints } from '../../shared/races'
import {
  RaceState,
  TrackStatus,
  type Practice,
  type Race,
  type StatusChange,
} from '../../shared/track'
import { trackDate } from '../../shared/trackTime'
import {
  MY_NAME_PATH,
  PEOPLE_PATH,
  StaffRole,
  type ListChanger,
  type Person,
  type PersonInput,
} from '../../shared/people'
import type { VisitCounts } from '../../shared/visits'
import { MOTO_LESSONS_PATH } from '../../shared/motoLessons'
import { SITE_ERRORS_PATH } from '../../shared/siteErrors'
import {
  MOTO_LIMITS_PATH,
  MOTO_USE_PATH,
  type MotoUse,
} from '../../shared/motoUse'
import { QUESTIONS_PATH, type QuestionLog } from '../../shared/questionLog'
import {
  USA_BMX_CANCEL_PATH,
  USA_BMX_RACES_PATH,
  UsaBmxProblem,
  notHere,
  toSend,
} from '../../shared/usaBmxRequests'
import {
  ADMIN_ALERTS_PATH,
  WEATHER_CHECK_PATH,
  WeatherQuestion,
  type WeatherCard,
} from '../../shared/weatherCheck'

export interface FakeSite {
  status: StatusChange | null
  /** The admin's fence alerts (D47); none answers as not found. */
  fence: AdminFence | null
  races: Race[]
  /** Today's practice, if announced. */
  practice: Practice | null
  closures: Closure[]
  /** When the closure log began. */
  since: string | null
  /** Riders USA BMX's standings hold (D44), and the day they were read. */
  riders: RiderPoints[]
  pointsReadOn: string | null
  /** More riders match than are shown. */
  ridersMore: boolean
  /** Seasons there are standings for, newest first. */
  pointsSeasons: string[]
  /** Each search asked, oldest first. */
  riderSearches: { name: string; season: string | null }[]
  /** What the admin's visitor counts say. */
  visits: VisitCounts
  /** What Open-Meteo answers; null fails the request. */
  weather: unknown
  /** What the site remembers of recent forecast runs (user, 2026-12-13). */
  rainMemory: unknown
  /** The Weather Service's forecast the site kept (user, 2027-01-01). */
  weatherService: unknown
  /** Rain measured nearby, sent with the remembered runs. */
  measuredRain: unknown
  /** Every call the page made to the site's API, in order. */
  calls: { method: string; path: string; body: unknown }[]
  /** How often an admin page said it's still open (not among `calls`). */
  stillHere: number
  /** Make the next call to this path fail with this message. */
  failNext: Map<string, string>
  /** While set, track status replies wait for it, answering as of when asked. */
  holdTrack: Promise<void> | null
  /** While set, closure log replies wait for it, answering as of when asked. */
  holdClosures: Promise<void> | null
  /** Closure log replies fail, once let go by `holdClosures`. */
  failClosures: boolean
  /** While set, alert subscription replies wait for it. */
  holdSubscription: Promise<void> | null
  /** While set, rider searches wait for it. */
  holdRiders: Promise<void> | null
  /** The site's public key for alerts; null when alerts aren't set up. */
  pushKey: string | null
  /** Each subscribed browser's alert topics, by its push address. */
  alerts: Map<string, string[]>
  /** The admin page's weather check (D32). */
  weatherCheck: WeatherCard
  failWeatherCheck: boolean
  /** Each browser's kinds of admin alerts, by push address. */
  adminAlerts: Map<string, string[]>
  /** Moto's questions for the admin page. */
  questionLog: QuestionLog
  motoUse: MotoUse
  /** Days of the 7-day track forecast the operator set. */
  planned: PlannedDay[]
  /** When the operator said "Leave it as it is today". */
  fineAt: string | null
  /** How the forecast did, for the admin's Forecast tab. */
  accuracy: AccuracyReply
  failAccuracy: boolean
  /** The dates Oak Mountain has on USA BMX; null when sending isn't set up. */
  usaBmx: Set<string> | null
  /** The track photos riders see (D45). */
  trackPhotos: TrackPhoto[]
  /** Who's signed in to the admin, and as what (PLAN item 20). */
  me: { email: string; role: StaffRole; name: string | null }
  /** The People list, the operator aside. */
  people: Person[]
  /** Others who can change the list, on ADMIN_EMAILS too. */
  others: ListChanger[]
  /** While set, the answer to who's signed in waits for it. */
  holdMe: Promise<void> | null
  /** New volunteers, to approve or deny (PLAN item 19). */
  newVolunteers: NewVolunteer[]
  /** The whole volunteer list (user, 2026-12-31). */
  volunteerList: ListedVolunteer[]
  /** Race leads for every race (PLAN item 19). */
  raceLeads: RaceLeads
  /** Every race's crew, for staff (PLAN item 19, D59). */
  crews: Crews
}

/** A made-up public key for alerts, as the site would give it. */
export const PUSH_KEY =
  'BAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8gISIjJCUmJygpKissLS4vMDEyMzQ1Njc4OTo7PD0-P0A'

/**
 * A race with this crew, its level counted again as the real site counts
 * it: without those who can't make it.
 */
const withCrew = (race: LeadCrew, crew: CrewMember[]): LeadCrew => ({
  ...race,
  crew,
  ...crewLevel(
    crew
      .filter((member) => member.answer !== CrewAnswer.NO)
      .map((member) => member.job),
  ),
})

/** Stands in for the Worker API and Open-Meteo in component tests. */
export function fakeSite(start: Partial<FakeSite> = {}): FakeSite {
  const site: FakeSite = {
    status: null,
    fence: null,
    races: [],
    practice: null,
    closures: [],
    since: null,
    riders: [],
    pointsReadOn: '2026-12-16',
    ridersMore: false,
    pointsSeasons: ['2026'],
    riderSearches: [],
    visits: {
      today: { visits: 0, visitors: 0 },
      week: { visits: 0, visitors: 0 },
      month: { visits: 0, visitors: 0 },
      alerts: 0,
      now: { site: 0, admin: 0 },
    },
    weather: null,
    rainMemory: null,
    weatherService: null,
    measuredRain: null,
    calls: [],
    failNext: new Map(),
    stillHere: 0,
    holdTrack: null,
    holdClosures: null,
    failClosures: false,
    holdSubscription: null,
    holdRiders: null,
    pushKey: PUSH_KEY,
    alerts: new Map(),
    weatherCheck: { chances: [], rainDays: [], question: null, answer: null },
    failWeatherCheck: false,
    adminAlerts: new Map(),
    questionLog: { days: [], questions: [] },
    motoUse: {
      limits: { visitor: 20, site: 300 },
      usual: { visitor: 20, site: 300 },
      most: { visitor: 100, site: 1500 },
      siteAsks: 0,
      people: [],
    },
    accuracy: { days: [] },
    failAccuracy: false,
    planned: [],
    fineAt: null,
    usaBmx: null,
    trackPhotos: [],
    me: { email: 'operator@example.com', role: StaffRole.OWNER, name: null },
    people: [],
    others: [],
    holdMe: null,
    newVolunteers: [],
    volunteerList: [],
    raceLeads: { you: null, leads: [], races: [] },
    crews: { races: [] },
    ...start,
  }
  const peopleList = () => ({
    you: { email: site.me.email, name: site.me.name },
    others: site.others,
    people: site.people,
  })
  const reply = (body: unknown, status = 200) =>
    Promise.resolve(Response.json(body, { status }))

  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL, init: RequestInit = {}) => {
      const url = new URL(String(input), 'http://localhost')
      if (url.hostname === 'api.open-meteo.com') {
        return site.weather === null
          ? reply({ error: true }, 500)
          : reply(site.weather)
      }
      // Said in the background while the page is open, so not among the
      // site's calls either.
      if (url.pathname === AdminPath.HERE) {
        site.stillHere++
        return new Response(null, { status: 204 })
      }
      // Read with the weather, so not among the site's calls.
      if (url.pathname === RAIN_MEMORY_PATH) {
        return reply({
          memory: site.rainMemory,
          measured: site.measuredRain,
          weatherService: site.weatherService,
        })
      }
      // Looked for in the header on every page, so not among the calls.
      if (url.pathname === CAMERAS_PATH) {
        return reply({ photos: site.trackPhotos })
      }
      // Read in the background at the bottom of Today, so not among the calls.
      if (url.pathname === ACTIVITY_PATH) {
        return reply({
          days: activityDays(trackDate(new Date()), [], []),
          pullsKnown: true,
        })
      }
      const method = init.method ?? Method.GET
      // Like the API: single-point races still on, after today, not makeups.
      const usaBmxMissing = (onUsaBmx: Set<string>) =>
        toSend(site.races, onUsaBmx, trackDate(new Date()))
      // Looked at again whenever the races change, so not among the calls.
      if (method === Method.GET && url.pathname === USA_BMX_RACES_PATH) {
        return site.usaBmx === null
          ? reply({ error: UsaBmxProblem.NOT_SET_UP }, 503)
          : reply({
              missing: usaBmxMissing(site.usaBmx),
              extra: notHere(site.races, site.usaBmx, trackDate(new Date())),
            })
      }
      const body = init.body ? JSON.parse(String(init.body)) : undefined
      site.calls.push({ method, path: url.pathname, body })
      const failure = site.failNext.get(url.pathname)
      if (failure) {
        site.failNext.delete(url.pathname)
        return reply({ error: failure }, 400)
      }
      const review = new RegExp(
        `^${VOLUNTEERS_PATH}/(\\d+)/(${Review.APPROVE}|${Review.DENY})$`,
      ).exec(url.pathname)
      if (review) {
        const id = Number(review[1])
        // Like the real site, it names the sign-ups it took over.
        const sent = new Set<unknown>(body?.takeOver ?? [])
        const taken = (
          site.newVolunteers.find((v) => v.id === id)?.takesOver ?? []
        ).filter((other) => sent.has(other.id))
        const moved = taken.map((other) => other.name)
        // They go with this one off the list, as on the real site.
        const gone = new Set([id, ...taken.map((other) => other.id)])
        site.newVolunteers = site.newVolunteers.filter((v) => !gone.has(v.id))
        if (review[2] === Review.DENY) {
          site.volunteerList = site.volunteerList.filter((v) => v.id !== id)
          // Off every race too, as the real site's crews leave out the denied.
          site.crews = {
            races: site.crews.races.map((race) =>
              withCrew(
                race,
                race.crew.filter((member) => member.id !== id),
              ),
            ),
          }
        }
        return reply({ volunteers: site.newVolunteers, moved })
      }
      if (`${method} ${url.pathname}` === `${Method.GET} ${CREWS_PATH}`) {
        return reply(site.crews)
      }
      if (
        (method === Method.PUT || method === Method.DELETE) &&
        url.pathname.startsWith(`${CREWS_PATH}/`)
      ) {
        const [date, id] = url.pathname.slice(CREWS_PATH.length + 1).split('/')
        const volunteer = site.volunteerList.find((v) => v.id === Number(id))
        const race = site.crews.races.find((r) => r.date === date)
        const onCrew = race?.crew.some((m) => m.id === Number(id)) ?? false
        // As the real site: off, someone on that race's crew; on, a race on
        // from today and someone on the list.
        if (method === Method.DELETE && (!race || !onCrew))
          return reply({ error: CrewJobProblem.NO_CREW }, 404)
        if (method === Method.PUT && (!race || !volunteer))
          return reply({ error: CrewJobProblem.NO_RACE }, 404)
        const crew: CrewMember[] =
          method === Method.DELETE
            ? race!.crew.filter((m) => m.id !== Number(id))
            : onCrew || !volunteer
              ? race!.crew
              : [
                  ...race!.crew,
                  {
                    id: volunteer.id,
                    firstName: volunteer.firstName,
                    lastName: volunteer.lastName,
                    phone: volunteer.phone,
                    likes: volunteer.likes,
                    job: null,
                    isNew: volunteer.isNew,
                    reminders: false,
                    answer: null,
                  },
                ]
        site.crews = {
          races: site.crews.races.map((r) =>
            r.date === date ? withCrew(r, crew) : r,
          ),
        }
        site.volunteerList = site.volunteerList.map((v) =>
          v.id !== Number(id)
            ? v
            : {
                ...v,
                races:
                  method === Method.DELETE
                    ? v.races.filter((d) => d !== date)
                    : [...new Set([...v.races, date])].sort(),
              },
        )
        return reply(site.crews)
      }
      const oneVolunteer = new RegExp(`^${VOLUNTEERS_PATH}/(\\d+)$`).exec(
        url.pathname,
      )
      if (oneVolunteer) {
        const id = Number(oneVolunteer[1])
        if (!site.volunteerList.some((v) => v.id === id))
          return reply({ error: CrewProblem.NO_VOLUNTEER }, 404)
        if (method === Method.DELETE) {
          site.volunteerList = site.volunteerList.filter((v) => v.id !== id)
          site.crews = {
            races: site.crews.races.map((race) =>
              withCrew(
                race,
                race.crew.filter((member) => member.id !== id),
              ),
            ),
          }
        } else {
          const sent = body as {
            firstName: string
            lastName: string
            phone: string
            email: string | null
            likes: Job[]
          }
          const phone = sent.phone.replace(/\D/g, '')
          site.volunteerList = site.volunteerList.map((v) =>
            v.id !== id
              ? v
              : {
                  ...v,
                  ...sent,
                  phone,
                  name: `${sent.firstName} ${sent.lastName}`,
                },
          )
        }
        return reply({ volunteers: site.volunteerList })
      }
      if (method === Method.POST && url.pathname.startsWith(`${CREWS_PATH}/`)) {
        const [date, id] = url.pathname.slice(CREWS_PATH.length + 1).split('/')
        const { job } = body as { job: Job | null }
        // As the real site: only someone on that race's crew, on from today.
        const onCrew = site.crews.races.some(
          (race) =>
            race.date === date &&
            race.crew.some((member) => member.id === Number(id)),
        )
        if (!onCrew) return reply({ error: CrewJobProblem.NO_CREW }, 404)
        site.crews = {
          ...site.crews,
          races: site.crews.races.map((race) =>
            race.date !== date
              ? race
              : withCrew(
                  race,
                  race.crew.map((member) =>
                    member.id === Number(id) ? { ...member, job } : member,
                  ),
                ),
          ),
        }
        return reply(site.crews)
      }
      if (`${method} ${url.pathname}` === `${Method.GET} ${RACE_LEADS_PATH}`) {
        return reply(site.raceLeads)
      }
      if (
        method === Method.POST &&
        url.pathname.startsWith(`${RACE_LEADS_PATH}/`)
      ) {
        const date = url.pathname.slice(RACE_LEADS_PATH.length + 1)
        const { leadId } = body as { leadId: number | null }
        site.raceLeads = {
          ...site.raceLeads,
          races: site.raceLeads.races.map((race) =>
            race.date === date ? { ...race, leadId } : race,
          ),
        }
        // The crews read the lead's name, as the real site's do.
        const lead =
          site.raceLeads.leads.find((choice) => choice.id === leadId)?.name ??
          null
        site.crews = {
          races: site.crews.races.map((race) =>
            race.date === date ? { ...race, lead } : race,
          ),
        }
        return reply(site.raceLeads)
      }
      if (
        `${method} ${url.pathname}` === `${Method.GET} ${NEW_VOLUNTEERS_PATH}`
      ) {
        return reply({ volunteers: site.newVolunteers })
      }
      if (
        `${method} ${url.pathname}` === `${Method.GET} ${VOLUNTEER_LIST_PATH}`
      ) {
        return reply({ volunteers: site.volunteerList })
      }
      const personId = /^\/admin\/api\/people\/(\d+)$/.exec(url.pathname)?.[1]
      if (personId !== undefined) {
        const id = Number(personId)
        if (method === Method.DELETE) {
          site.people = site.people.filter((p) => p.id !== id)
        } else {
          site.people = site.people.map((p) =>
            p.id === id ? { ...p, ...(body as PersonInput) } : p,
          )
        }
        return reply(peopleList())
      }
      const byDate = () =>
        [...site.races].sort((a, b) => a.date.localeCompare(b.date))
      switch (`${method} ${url.pathname}`) {
        case `${Method.GET} ${PushPath.KEY}`:
          return site.pushKey === null
            ? reply({ error: PushProblem.NOT_SET_UP }, 503)
            : reply({ key: site.pushKey })
        case `${Method.POST} ${PushPath.SUBSCRIPTION}`: {
          const { endpoint, topics } = body as {
            endpoint: string
            topics: string[]
          }
          if (site.holdSubscription) await site.holdSubscription
          if (topics.length === 0) site.alerts.delete(endpoint)
          else site.alerts.set(endpoint, topics)
          return reply({ topics })
        }
        case `${Method.POST} ${PushPath.TOPICS}`: {
          const { endpoint } = body as { endpoint: string }
          return reply({ topics: site.alerts.get(endpoint) ?? [] })
        }
        case `${Method.GET} ${ApiPath.TRACK}`: {
          // Like the API: races from today on.
          const today = trackDate(new Date())
          const body = {
            status: site.status,
            races: byDate().filter((r) => r.date >= today),
            practice: site.practice,
            planned: site.planned,
            fineAt: site.fineAt,
          }
          if (site.holdTrack) await site.holdTrack
          return reply(body)
        }
        case `${Method.GET} ${WEATHER_CHECK_PATH}`:
          return site.failWeatherCheck
            ? reply({ error: 'Nothing here.' }, 500)
            : reply(site.weatherCheck)
        case `${Method.POST} ${WEATHER_CHECK_PATH}`:
          site.weatherCheck = {
            ...site.weatherCheck,
            question: null,
            answer: body.answer,
          }
          return reply({ answer: body.answer })
        case `${Method.POST} ${OutlookPath.ADMIN}`:
          site.planned = site.planned.filter((p) => p.date !== body.date)
          if (body.forecast !== null)
            site.planned = [
              ...site.planned,
              { date: body.date, forecast: body.forecast },
            ].sort((a, b) => a.date.localeCompare(b.date))
          return reply({ planned: site.planned })
        case `${Method.POST} ${USA_BMX_RACES_PATH}`: {
          const onUsaBmx = site.usaBmx
          if (onUsaBmx === null)
            return reply({ error: UsaBmxProblem.NOT_SET_UP }, 503)
          const picked = new Set<string>(body.dates)
          const sent = usaBmxMissing(onUsaBmx)
            .map((race) => race.date)
            .filter((date) => picked.has(date))
          for (const date of sent) onUsaBmx.add(date)
          return reply({ sent, failed: null })
        }
        case `${Method.POST} ${USA_BMX_CANCEL_PATH}`: {
          const onUsaBmx = site.usaBmx
          if (onUsaBmx === null)
            return reply({ error: UsaBmxProblem.NOT_SET_UP }, 503)
          const extra = new Set(
            notHere(site.races, onUsaBmx, trackDate(new Date())),
          )
          const cancelled = (body.dates as string[]).filter((date) =>
            extra.has(date),
          )
          for (const date of cancelled) onUsaBmx.delete(date)
          return reply({ cancelled, failed: null })
        }
        case `${Method.GET} ${QUESTIONS_PATH}`:
          return reply(site.questionLog)
        case `${Method.POST} ${MOTO_LIMITS_PATH}`: {
          const { fromNowOn, ...limits } = body
          const usual = fromNowOn ? limits : site.motoUse.usual
          site.motoUse = { ...site.motoUse, limits, usual }
          return reply({ limits, usual })
        }
        case `${Method.GET} ${MOTO_USE_PATH}`:
          return reply(site.motoUse)
        case `${Method.GET} ${MOTO_LESSONS_PATH}`:
          return reply({ lessons: [] })
        case `${Method.GET} ${AdminPath.TO_MAKE_UP}`: {
          // Like the API: postponed, with no new date or one still ahead.
          const today = trackDate(new Date())
          return reply({
            races: byDate().filter(
              (r) =>
                r.state === RaceState.POSTPONED &&
                (r.postponedTo === null || r.postponedTo >= today),
            ),
          })
        }
        case `${Method.GET} ${SITE_ERRORS_PATH}`:
          return reply({ errors: [] })
        case `${Method.GET} ${ACCURACY_PATH}`:
          if (site.failAccuracy) return reply({ error: 'Nothing here.' }, 500)
          return reply(site.accuracy)
        case `${Method.POST} ${ADMIN_ALERTS_PATH}`: {
          if (Array.isArray(body.topics)) {
            if (body.topics.length === 0) site.adminAlerts.delete(body.endpoint)
            else site.adminAlerts.set(body.endpoint, body.topics)
          }
          const topics = site.adminAlerts.get(body.endpoint) ?? []
          return reply({ on: topics.length > 0, topics })
        }
        case `${Method.GET} ${ApiPath.RIDERS}`: {
          // As the API matches: each word starts a part of the name.
          const name = url.searchParams.get('name') ?? ''
          const season = url.searchParams.get('season')
          site.riderSearches.push({ name, season })
          if (site.holdRiders) await site.holdRiders
          const words = searchWords(name)
          const riders =
            searchLetters(name) < MIN_SEARCH_LETTERS
              ? []
              : site.riders.filter((rider) => {
                  const [first, ...last] = rider.name.toUpperCase().split(' ')
                  return nameMatches(words, first, last.join(' '))
                })
          return reply({
            season: season ?? site.pointsSeasons[0],
            seasons: site.pointsSeasons,
            readOn: site.pointsReadOn,
            more: site.ridersMore,
            riders,
          })
        }
        case `${Method.GET} ${ApiPath.CLOSURES}`: {
          const body = { closures: site.closures, since: site.since }
          if (site.holdClosures) await site.holdClosures
          if (site.failClosures) return reply({ error: 'Nothing here.' }, 500)
          return reply(body)
        }
        case `${Method.GET} ${AdminPath.VISITS}`:
          return reply(site.visits)
        case `${Method.GET} ${AdminPath.ME}`:
          if (site.holdMe) await site.holdMe
          return reply(site.me)
        case `${Method.GET} ${PEOPLE_PATH}`:
          return reply(peopleList())
        case `${Method.POST} ${PEOPLE_PATH}`: {
          const person = body as PersonInput
          if (site.people.some((p) => p.email === person.email)) {
            return reply({ error: 'That email is already on the list.' }, 409)
          }
          const id = Math.max(0, ...site.people.map((p) => p.id)) + 1
          site.people = [...site.people, { ...person, id, races: 0 }]
          return reply(peopleList())
        }
        case `${Method.POST} ${MY_NAME_PATH}`:
          site.me = { ...site.me, name: (body as { name: string }).name.trim() }
          return reply(peopleList())
        case `${Method.GET} ${ADMIN_FENCE_PATH}`:
          return site.fence
            ? reply(site.fence)
            : reply({ error: 'Nothing here.' }, 404)
        case `${Method.PUT} ${ADMIN_FENCE_PATH}`:
          if (!site.fence) return reply({ error: 'Nothing here.' }, 404)
          site.fence = { ...site.fence, settings: body }
          return reply(site.fence)
        case `${Method.POST} ${AdminPath.STATUS}`:
          // Closing carries the fence alerts box, ticked unless sent unticked.
          if (site.fence && body.status !== TrackStatus.OPEN)
            site.fence = {
              ...site.fence,
              settings: {
                ...site.fence.settings,
                isOnWhenClosed: body.fenceAlerts !== false,
              },
            }
          site.status = {
            status: body.status,
            changedAt: new Date().toISOString(),
          }
          // Like the API: the question goes once the status answers it.
          if (
            (site.weatherCheck.question === WeatherQuestion.CLOSE &&
              body.status === TrackStatus.CLOSED_WET) ||
            (site.weatherCheck.question === WeatherQuestion.REOPEN &&
              body.status === TrackStatus.OPEN)
          )
            site.weatherCheck = { ...site.weatherCheck, question: null }
          return reply(site.status)
        case `${Method.DELETE} ${AdminPath.PRACTICE}`:
          site.practice = null
          return reply({ practice: null })
        case `${Method.POST} ${AdminPath.PRACTICE}`:
          site.practice = {
            date: trackDate(new Date()),
            start: body.start,
            end: body.end,
            isOn: body.isOn,
          }
          return reply({ practice: site.practice })
        case `${Method.POST} ${AdminPath.RACES}`:
          for (const date of body.dates) {
            // Like the API: saving a race's details keeps whether it's on.
            const was = site.races.find((r) => r.date === date)
            site.races = site.races.filter((r) => r.date !== date)
            site.races.push({
              state: was?.state ?? RaceState.ON,
              postponedTo: was?.postponedTo ?? null,
              makeupFor: was?.makeupFor ?? null,
              date,
              practiceStart: body.practiceStart,
              practiceEnd: body.practiceEnd,
              clinics: body.clinics ?? [],
              name: body.name ?? null,
              fee: body.fee ?? null,
              points: body.points ?? RacePoints.SINGLE,
            })
          }
          return reply({ races: byDate() })
      }
      const stateChange = new RegExp(`^${AdminPath.RACES}/(.+)/state$`).exec(
        url.pathname,
      )
      if (method === Method.POST && stateChange) {
        // Like the API: postponing to a date puts a makeup race there, with
        // the same details, linked back (D42).
        const was = site.races.find((r) => r.date === stateChange[1])
        const to =
          body.state === RaceState.POSTPONED ? (body.postponedTo ?? null) : null
        if (
          was &&
          to !== null &&
          !site.races.some((r) => r.makeupFor === was.date && r.date === to)
        ) {
          site.races = [
            ...site.races.filter((r) => r.makeupFor !== was.date),
            {
              ...was,
              ...body.makeup,
              date: to,
              state: RaceState.ON,
              postponedTo: null,
              makeupFor: was.date,
            },
          ]
        } else if (to !== null && body.makeup) {
          site.races = site.races.map((r) =>
            r.date === to ? { ...r, ...body.makeup } : r,
          )
        }
        site.races = site.races.map((r) =>
          r.date === stateChange[1]
            ? {
                ...r,
                state: body.state,
                postponedTo:
                  body.state === RaceState.POSTPONED
                    ? (body.postponedTo ?? null)
                    : null,
              }
            : r,
        )
        return reply({ races: byDate() })
      }
      // Like the API: a fix rewrites the closure, and the status if it's
      // the one going on now; a delete takes it off.
      const fixed = new RegExp(`^${AdminPath.CLOSURES}/(\\d+)$`).exec(
        url.pathname,
      )
      if (fixed && (method === Method.POST || method === Method.DELETE)) {
        const id = Number(fixed[1])
        site.closures =
          method === Method.DELETE
            ? site.closures.filter((c) => c.id !== id)
            : site.closures.map((c) => (c.id === id ? { id, ...body } : c))
        const going = site.closures.find((c) => c.id === id && c.to === null)
        if (going) site.status = { status: going.reason, changedAt: going.from }
        return reply({
          closures: site.closures,
          since: site.since,
          status: site.status,
        })
      }
      const removal = new RegExp(`^${AdminPath.RACES}/(.+)$`).exec(url.pathname)
      if (method === Method.DELETE && removal) {
        site.races = site.races.filter((r) => r.date !== removal[1])
        return reply({ races: byDate() })
      }
      return reply({ error: 'Nothing here.' }, 404)
    }),
  )
  return site
}
