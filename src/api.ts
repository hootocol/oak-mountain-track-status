import { visitorHeader } from './visitorId'
import { volunteerHeader } from './volunteerKey'
import { inHomeScreenApp } from './homeScreen'
import type { CrewAnswer } from '../shared/crewReminders'
import {
  CREW_PATH,
  MY_ANSWER_PATH,
  MY_CREW_PATH,
  MY_REMINDERS_PATH,
  NEW_VOLUNTEERS_PATH,
  VOLUNTEER_LIST_PATH,
  approvePath,
  denyPath,
  volunteerPath,
  type VolunteerDetails,
  type CrewSeason,
  type ListedVolunteer,
  type NewVolunteer,
  type SignUpSent,
  RACE_LEADS_PATH,
  raceLeadPath,
  type RaceLeads,
  CREWS_PATH,
  crewJobPath,
  type Crews,
  type Job,
} from '../shared/crew'
import { ACCURACY_PATH, type AccuracyReply } from '../shared/forecastAccuracy'
import { ACTIVITY_PATH, type SiteActivity } from '../shared/activity'
import {
  DAY_NOTE_PATH,
  FORECAST_CHANGE_PATH,
  FORECAST_DECISION_PATH,
  type ChangeDecision,
  type ChangeStage,
  FORECAST_REVIEW_PATH,
  type DayNote,
  type ReviewTurn,
  type ForecastChange,
} from '../shared/forecastReview'
import {
  AdminPath,
  ApiPath,
  closurePath,
  racePath,
  raceStatePath,
} from '../shared/apiPaths'
import { ContentType, Header, Method } from '../shared/http'
import {
  OutlookPath,
  type PlannedDay,
  type PlannedForecast,
} from '../shared/outlook'
import {
  PushPath,
  type AdminAlertTopic,
  type AlertTopic,
} from '../shared/alerts'
import type { Closure, ClosureFix } from '../shared/closures'
import {
  MY_NAME_PATH,
  PEOPLE_PATH,
  personPath,
  type ListChanger,
  type Person,
  type PersonInput,
  type StaffRole,
} from '../shared/people'
import { searchQuery, type RiderSearch } from '../shared/riderPoints'
import {
  RaceState,
  type Practice,
  type Race,
  type RaceSetup,
  type StatusChange,
  type TrackStatus,
} from '../shared/track'
import type { VisitCounts } from '../shared/visits'
import {
  SITE_ERRORS_PATH,
  clearPath,
  type SiteErrors,
} from '../shared/siteErrors'
import {
  MOTO_LESSONS_PATH,
  lessonPath,
  type MotoLessons,
} from '../shared/motoLessons'
import {
  MOTO_LIMITS_PATH,
  MOTO_USE_PATH,
  type MotoLimits,
  type MotoUse,
} from '../shared/motoUse'
import { QUESTIONS_PATH, type QuestionLog } from '../shared/questionLog'
import {
  FEEDBACK_ADMIN_PATH,
  FEEDBACK_PATH,
  type FeedbackKind,
  type FeedbackLog,
} from '../shared/feedback'
import {
  ADMIN_ALERTS_PATH,
  WEATHER_CHECK_PATH,
  type WeatherAnswer,
  type WeatherCard,
} from '../shared/weatherCheck'
import {
  USA_BMX_CANCEL_PATH,
  USA_BMX_RACES_PATH,
  type UsaBmxCancelled,
  type UsaBmxRaces,
  type UsaBmxSent,
} from '../shared/usaBmxRequests'
import {
  ADMIN_CAMERAS_PATH,
  CAMERAS_PATH,
  CameraAdminPath,
  adminCameraFencePath,
  adminCameraPath,
  type BrowserSignIn,
  type BrowserSignInDone,
  type CameraAccount,
  type ClipCheck,
  type CameraShown,
  type TrackPhotos,
} from '../shared/cameras'
import {
  ADMIN_FENCE_PATH,
  FENCE_CLIPS_PATH,
  FENCE_PAUSE_PATH,
  FENCE_TEST_PATH,
  type AdminFence,
  type FenceClip,
  type FenceSettings,
  type FenceTestSent,
} from '../shared/fence'
import {
  FILE_NAME_HEADER,
  MEDIA_PATH,
  mediaItemPath,
  type MediaItem,
  type MediaLibrary,
} from '../shared/media'

export interface TrackReply {
  status: StatusChange | null
  races: Race[]
  /** Today's practice, if announced. */
  practice: Practice | null
  /** Days of the 7-day track forecast the operator set, tomorrow on (D35). */
  planned: PlannedDay[]
  /**
   * When the operator said "Leave it as it is today" on the weather card
   * (user, 2027-01-02); left out by a reply kept from before it.
   */
  fineAt?: string | null
}

export class ApiError extends Error {}

/** The closure log, and when it began: the first status change kept. */
export interface ClosureLog {
  closures: Closure[]
  since: string | null
}

/** The log after a fix, with the status it leaves. */
export interface FixedLog extends ClosureLog {
  status: StatusChange | null
}

const OFFLINE = "Couldn't reach the site. Check your connection and try again."
const FAILED = 'Something went wrong. Try again in a minute.'

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    // The phone's own number, for Moto's and the site's daily limits (D26).
    const headers = new Headers(init.headers)
    for (const [name, value] of Object.entries(visitorHeader()))
      if (!headers.has(name)) headers.set(name, value)
    response = await fetch(path, { ...init, headers })
  } catch {
    throw new ApiError(OFFLINE)
  }
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = (body as { error?: unknown } | null)?.error
    throw new ApiError(typeof error === 'string' ? error : FAILED)
  }
  return body as T
}

const send = (method: Method, body?: unknown): RequestInit =>
  body === undefined
    ? { method }
    : {
        method,
        headers: { [Header.CONTENT_TYPE]: ContentType.JSON },
        body: JSON.stringify(body),
      }

/** Who's signed in to the admin, as what, and the name volunteers see. */
export interface SignedIn {
  email: string
  role: StaffRole
  name: string | null
}

/** You, the other operators (on ADMIN_EMAILS), then everyone else who signs in. */
export interface PeopleList {
  you: { email: string; name: string | null }
  /** Others who can change the list, set up outside the app. */
  others: ListChanger[]
  people: Person[]
}

/** A request, with the phone's secret as a volunteer (PLAN item 19). */
const asVolunteer = (init: RequestInit = {}): RequestInit => ({
  ...init,
  headers: {
    ...(init.headers as Record<string, string>),
    ...volunteerHeader(),
  },
})

export const api = {
  /** The season's crews, and this phone's sign-up. */
  crew: () => call<CrewSeason>(CREW_PATH, asVolunteer()),
  /** Signs this phone up for exactly these races, or changes its sign-up. */
  signUp: (sent: SignUpSent) =>
    call<CrewSeason>(
      MY_CREW_PATH,
      // Whether it's made in an iPhone's or iPad's Home Screen app, for
      // staff (user, 2027-01-01). Not the app Android or a computer
      // installs: those share the browser's memory, and a browser there
      // gets reminders too, so a sign-up there never needs taking over.
      asVolunteer(send(Method.POST, { ...sent, inApp: inHomeScreenApp() })),
    ),
  /** Takes this phone's volunteer off the list for good. */
  leaveCrew: () =>
    call<CrewSeason>(MY_CREW_PATH, asVolunteer(send(Method.DELETE))),
  /** This phone's answer to "Still coming?" for one race. */
  answerCrew: (date: string, answer: CrewAnswer) =>
    call<CrewSeason>(
      MY_ANSWER_PATH,
      asVolunteer(send(Method.POST, { date, answer })),
    ),
  /** A volunteer's reminders on, for this phone's alerts; or off. */
  setReminders: (subscription: PushSubscriptionJSON | null) =>
    call<CrewSeason>(
      MY_REMINDERS_PATH,
      asVolunteer(
        send(
          Method.POST,
          subscription === null
            ? { on: false }
            : {
                endpoint: subscription.endpoint,
                keys: subscription.keys,
                on: true,
              },
        ),
      ),
    ),
  /** Race leads for every race; any staff sets any race's. */
  raceLeads: () => call<RaceLeads>(RACE_LEADS_PATH),
  setRaceLead: (date: string, leadId: number | null) =>
    call<RaceLeads>(raceLeadPath(date), send(Method.POST, { leadId })),
  /** A race lead's crews: full names, numbers and jobs. */
  crews: () => call<Crews>(CREWS_PATH),
  setCrewJob: (date: string, volunteerId: number, job: Job | null) =>
    call<Crews>(crewJobPath(date, volunteerId), send(Method.POST, { job })),
  /** Puts a volunteer on a race's crew (user, 2027-01-01). */
  putOnCrew: (date: string, volunteerId: number) =>
    call<Crews>(crewJobPath(date, volunteerId), send(Method.PUT, {})),
  takeOffCrew: (date: string, volunteerId: number) =>
    call<Crews>(crewJobPath(date, volunteerId), send(Method.DELETE)),
  /** Fixes a volunteer's details (user, 2027-01-01). */
  saveVolunteer: (id: number, details: VolunteerDetails) =>
    call<{ volunteers: ListedVolunteer[] }>(
      volunteerPath(id),
      send(Method.POST, details),
    ),
  /** Takes a volunteer off the list, and every race. */
  removeVolunteer: (id: number) =>
    call<{ volunteers: ListedVolunteer[] }>(
      volunteerPath(id),
      send(Method.DELETE),
    ),
  /** New volunteers, for staff to approve or deny. */
  newVolunteers: () =>
    call<{ volunteers: NewVolunteer[] }>(NEW_VOLUNTEERS_PATH),
  /**
   * `takeOver`: the sign-ups shown on it to take over ("Approve and move");
   * `moved` names those the site did.
   */
  approveVolunteer: (id: number, takeOver: readonly number[] = []) =>
    call<{ volunteers: NewVolunteer[]; moved: string[] }>(
      approvePath(id),
      send(Method.POST, { takeOver }),
    ),
  denyVolunteer: (id: number) =>
    call<{ volunteers: NewVolunteer[] }>(denyPath(id), send(Method.POST, {})),
  /** Everyone on the volunteer list but the denied (user, 2026-12-31). */
  volunteerList: () =>
    call<{ volunteers: ListedVolunteer[] }>(VOLUNTEER_LIST_PATH),
  track: () => call<TrackReply>(ApiPath.TRACK),
  /** Sets one of the next 7 days, or (null) puts it back to the weather's. */
  setPlanned: (date: string, forecast: PlannedForecast | null) =>
    call<{ planned: PlannedDay[] }>(
      OutlookPath.ADMIN,
      send(Method.POST, { date, forecast }),
    ),
  /** The site's public key for alerts (D28); fails when they aren't set up. */
  pushKey: () => call<{ key: string }>(PushPath.KEY),
  /** Saves which alerts a browser gets; no topics stops them. */
  saveAlerts: (subscription: PushSubscriptionJSON, topics: AlertTopic[]) =>
    call<{ topics: AlertTopic[] }>(
      PushPath.SUBSCRIPTION,
      send(Method.POST, {
        endpoint: subscription.endpoint,
        keys: subscription.keys,
        topics,
      }),
    ),
  alertTopics: (endpoint: string) =>
    call<{ topics: AlertTopic[] }>(
      PushPath.TOPICS,
      send(Method.POST, { endpoint }),
    ),
  closures: () => call<ClosureLog>(ApiPath.CLOSURES),
  /** Fixes a closure's reason or times (user, 2026-12-30). */
  fixClosure: (id: number, fix: ClosureFix) =>
    call<FixedLog>(closurePath(id), send(Method.POST, fix)),
  /** Deletes a closure set by mistake. */
  deleteClosure: (id: number) =>
    call<FixedLog>(closurePath(id), send(Method.DELETE)),
  /** Riders' points by name (D44). */
  riders: (name: string, season: string | null = null) =>
    call<RiderSearch>(`${ApiPath.RIDERS}?${searchQuery(name, season)}`),
  me: () => call<SignedIn>(AdminPath.ME),
  /** The People list (PLAN item 20): the operator's only. */
  people: () => call<PeopleList>(PEOPLE_PATH),
  addPerson: (person: PersonInput) =>
    call<PeopleList>(PEOPLE_PATH, send(Method.POST, person)),
  changePerson: (id: number, person: PersonInput) =>
    call<PeopleList>(personPath(id), send(Method.POST, person)),
  removePerson: (id: number) =>
    call<PeopleList>(personPath(id), send(Method.DELETE)),
  /** The operator's own name, as volunteers see it when they lead. */
  setMyName: (name: string) =>
    call<PeopleList>(MY_NAME_PATH, send(Method.POST, { name })),
  /** The local races USA BMX doesn't have yet (D41). */
  usaBmxRaces: () => call<UsaBmxRaces>(USA_BMX_RACES_PATH),
  /** Sends the races picked to USA BMX, saying which went (D41). */
  sendUsaBmxRaces: (dates: string[]) =>
    call<UsaBmxSent>(USA_BMX_RACES_PATH, send(Method.POST, { dates })),
  /** Cancels on USA BMX races this calendar doesn't have (user, 2026-12-15). */
  cancelUsaBmxRaces: (dates: string[]) =>
    call<UsaBmxCancelled>(USA_BMX_CANCEL_PATH, send(Method.POST, { dates })),
  /** The weather check (D32): today's and the coming days' chances. */
  weatherCheck: () => call<WeatherCard>(WEATHER_CHECK_PATH),
  answerWeather: (answer: WeatherAnswer) =>
    call<{ answer: WeatherAnswer }>(
      WEATHER_CHECK_PATH,
      send(Method.POST, { answer }),
    ),
  /** This browser's kinds of admin alerts, set to `topics` if given. */
  adminAlerts: (
    subscription: PushSubscriptionJSON,
    topics?: AdminAlertTopic[],
  ) =>
    call<{ topics: AdminAlertTopic[] }>(
      ADMIN_ALERTS_PATH,
      send(Method.POST, {
        endpoint: subscription.endpoint,
        keys: subscription.keys,
        topics,
      }),
    ),
  visits: () => call<VisitCounts>(AdminPath.VISITS),
  activity: () => call<SiteActivity>(ACTIVITY_PATH),
  /** An admin page still open, for who's on them right now (D26). */
  stillHere: () => call<null>(AdminPath.HERE, send(Method.POST, {})),
  /** Moto's questions, the last 30 days (user, 2026-12-13). */
  questions: () => call<QuestionLog>(QUESTIONS_PATH),
  motoUse: () => call<MotoUse>(MOTO_USE_PATH),
  /** Moto's limits, for today only or from now on (user, 2026-12-15). */
  setMotoLimits: (limits: MotoLimits, fromNowOn: boolean) =>
    call<Pick<MotoUse, 'limits' | 'usual'>>(
      MOTO_LIMITS_PATH,
      send(Method.POST, fromNowOn ? { ...limits, fromNowOn } : limits),
    ),
  /** What the operator taught Moto (user, 2026-12-16). */
  motoLessons: () => call<MotoLessons>(MOTO_LESSONS_PATH),
  teachMoto: (lesson: string) =>
    call<MotoLessons>(MOTO_LESSONS_PATH, send(Method.POST, { lesson })),
  forgetLesson: (id: number) =>
    call<MotoLessons>(lessonPath(id), send(Method.DELETE)),
  /** The site's errors, newest first (user, 2026-12-16). */
  siteErrors: () => call<SiteErrors>(SITE_ERRORS_PATH),
  /** Clears those last seen at or before the newest shown. */
  clearSiteErrors: (through: string) =>
    call<SiteErrors>(clearPath(through), send(Method.DELETE)),
  /** Feedback about the site, from a rider (user, 2026-12-13). */
  sendFeedback: (message: string, kind: FeedbackKind | null, page: string) =>
    call<{ sent: true }>(
      FEEDBACK_PATH,
      send(Method.POST, { message, kind, page }),
    ),
  /** The feedback kept, for the admin page. */
  feedback: () => call<FeedbackLog>(FEEDBACK_ADMIN_PATH),
  /** The operator's note on today, for the forecast (user, 2026-12-14). */
  dayNote: () => call<DayNote>(DAY_NOTE_PATH),
  /** Keeps a day's note, or (empty) takes it away. */
  saveDayNote: (date: string, note: string) =>
    call<DayNote>(DAY_NOTE_PATH, send(Method.POST, { date, note })),
  /** Claude's next turn suggesting changes to the forecast's rules. */
  reviewForecast: (turns: ReviewTurn[]) =>
    call<{ text: string }>(FORECAST_REVIEW_PATH, send(Method.POST, { turns })),
  /** The newest changes sent, each at its stage. */
  forecastChanges: () =>
    call<{ changes: ForecastChange[] }>(FORECAST_CHANGE_PATH),
  /** The operator's decision on a change waiting for it. */
  decideForecastChange: (number: number, decision: ChangeDecision) =>
    call<{ stage: ChangeStage }>(
      FORECAST_DECISION_PATH,
      send(Method.POST, { number, decision }),
    ),
  /** Sends a change agreed to GitHub for Claude Code to make. */
  requestForecastChange: (turns: ReviewTurn[]) =>
    call<{ url: string }>(FORECAST_CHANGE_PATH, send(Method.POST, { turns })),
  /** How the track forecast did, a year back (D36). */
  accuracy: () => call<AccuracyReply>(ACCURACY_PATH),
  /** Sets the status; closing carries the fence alerts box (D47). */
  setStatus: (status: TrackStatus, fenceAlerts?: boolean) =>
    call<StatusChange>(
      AdminPath.STATUS,
      send(Method.POST, { status, fenceAlerts }),
    ),
  /** Whether fence alerts are on now and why, and their settings (D47). */
  fence: () => call<AdminFence>(ADMIN_FENCE_PATH),
  /** Changes only the settings given; the rest stay as the server has them. */
  saveFence: (change: Partial<FenceSettings>) =>
    call<AdminFence>(ADMIN_FENCE_PATH, send(Method.PUT, change)),
  pauseFence: (hours: number) =>
    call<AdminFence>(FENCE_PAUSE_PATH, send(Method.POST, { hours })),
  /** A camera's fence alert, kept apart from where its photos show. */
  setCameraFence: (id: number, isFenceAlert: boolean) =>
    call<AdminFence>(
      adminCameraFencePath(id),
      send(Method.PUT, { isFenceAlert }),
    ),
  /** A test fence alert to this phone's alerts (D49). */
  testFence: () => call<FenceTestSent>(FENCE_TEST_PATH, send(Method.POST, {})),
  /** Riders' fence clips, the last 7 days. */
  fenceClips: () => call<{ clips: FenceClip[] }>(FENCE_CLIPS_PATH),
  /** Puts races on the dates, or replaces what's set for them. */
  scheduleRaces: (dates: string[], setup: RaceSetup) =>
    call<{ races: Race[] }>(
      AdminPath.RACES,
      send(Method.POST, { dates, ...setup }),
    ),
  /** Postponed races not made up yet, past ones too (user, 2026-12-15). */
  racesToMakeUp: () => call<{ races: Race[] }>(AdminPath.TO_MAKE_UP),
  /** Takes back today's practice announcement. */
  clearPractice: () =>
    call<{ practice: null }>(AdminPath.PRACTICE, send(Method.DELETE)),
  announcePractice: (isOn: boolean, start: string, end: string) =>
    call<{ practice: Practice }>(
      AdminPath.PRACTICE,
      send(Method.POST, { isOn, start, end }),
    ),
  /**
   * Puts a race on, postponed (to a date, once known, with its makeup's own
   * details) or cancelled.
   */
  setRaceState: (
    date: string,
    state: RaceState,
    postponedTo?: string | null,
    makeup?: RaceSetup,
  ) =>
    call<{ races: Race[] }>(
      raceStatePath(date),
      send(
        Method.POST,
        state !== RaceState.POSTPONED
          ? { state }
          : makeup && postponedTo
            ? { state, postponedTo, makeup }
            : { state, postponedTo },
      ),
    ),
  /** The photo library (D39), newest first. */
  media: () => call<MediaLibrary>(MEDIA_PATH),
  /** Adds a photo or video: the file itself, with its name. */
  addMedia: (file: File) =>
    call<{ item: MediaItem }>(MEDIA_PATH, {
      method: Method.POST,
      headers: {
        [Header.CONTENT_TYPE]: file.type,
        [FILE_NAME_HEADER]: encodeURIComponent(file.name),
      },
      body: file,
    }),
  describeMedia: (id: number, description: string) =>
    call<{ item: MediaItem }>(
      mediaItemPath(id),
      send(Method.POST, { description }),
    ),
  removeMedia: (id: number) =>
    call<{ removed: number }>(mediaItemPath(id), send(Method.DELETE)),
  removeRace: (date: string) =>
    call<{ races: Race[] }>(racePath(date), send(Method.DELETE)),
  /** The track cameras' photos on the site (D45). */
  trackPhotos: () => call<TrackPhotos>(CAMERAS_PATH),
  /** The Blink sign-in and each camera, for the admin page. */
  cameras: () => call<CameraAccount>(ADMIN_CAMERAS_PATH),
  /** The password goes to Blink through the site, which never keeps it. */
  blinkSignIn: (email: string, password: string) =>
    call<CameraAccount>(
      CameraAdminPath.SIGN_IN,
      send(Method.POST, { email, password }),
    ),
  blinkCode: (code: string) =>
    call<CameraAccount>(CameraAdminPath.CODE, send(Method.POST, { code })),
  /** A Blink sign-in link for the operator's own browser (user, 2026-12-18). */
  blinkBrowserLink: () =>
    call<BrowserSignIn>(CameraAdminPath.BROWSER_SIGN_IN, send(Method.POST, {})),
  /** Finishes it with the address (or console line) it ended at. */
  blinkBrowserAddress: (address: string) =>
    call<BrowserSignInDone>(
      CameraAdminPath.BROWSER_ADDRESS,
      send(Method.POST, { address }),
    ),
  blinkSignOut: () =>
    call<CameraAccount>(CameraAdminPath.SIGN_OUT, send(Method.POST, {})),
  readCameras: () =>
    call<CameraAccount>(CameraAdminPath.READ, send(Method.POST, {})),
  /** Checks Blink lets the site get clips and their alert setting (D47). */
  checkClips: () =>
    call<ClipCheck>(CameraAdminPath.CHECK_CLIPS, send(Method.POST, {})),
  showCamera: (id: number, shown: CameraShown) =>
    call<CameraAccount>(adminCameraPath(id), send(Method.PUT, { shown })),
}

export function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : FAILED
}
