import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { trackDate } from '../../shared/trackTime'
import { useAdminApp } from '../adminApp'
import { api, messageOf, type SignedIn } from '../api'
import { StaffRole, canManagePeople } from '../../shared/people'
import { AlertsBell } from '../components/AlertsBell'
import { TappedAlert } from '../components/TappedAlert'
import { staffAlerts } from '../components/alertsSources'
import {
  FlagIcon,
  FeedbackIcon,
  ForecastIcon,
  PhotoIcon,
  PostIcon,
  QuestionIcon,
  ReloadIcon,
  TodayIcon,
} from '../components/icons'
import { Path, SITE_NAV_CLASS, usePath } from '../navigation'
import { Link } from '../router'
import { SwipePages } from '../SwipePages'
import { useNow } from '../useNow'
import { useTrack } from '../useTrack'
import { FeedbackTab } from './admin/FeedbackTab'
import { ForecastTab } from './admin/ForecastTab'
import { PhotosTab } from './admin/PhotosTab'
import { PostsTab } from './admin/PostsTab'
import { QuestionsTab } from './admin/QuestionsTab'
import { TeachMoto } from './admin/TeachMoto'
import { AdminWords } from './admin/adminWords'
import { reloadPage } from '../appUpdate'
import { RacesTab, type RaceSheetState } from './admin/RacesTab'
import { TodayTab } from './admin/TodayTab'
import { FenceStrip } from './admin/FenceAlerts'
import { SiteErrorsFold } from './admin/SiteErrorsFold'
import { Trouble } from './admin/Trouble'
import { NewVolunteers } from './admin/NewVolunteers'
import { VolunteerSign } from './admin/VolunteerSign'
import { RaceStaffing } from './admin/Crews'
import { PeopleSection } from './admin/PeopleSection'
import { LeadWords } from './admin/leadWords'
import type { AdminTools, Notice, Problem } from './admin/tools'
import { whileShown } from '../visit'

/** The admin's own menu, in place of the site's (D23). */
const TABS: { path: string; name: string; icon: ReactNode }[] = [
  { path: Path.ADMIN, name: 'Today', icon: <TodayIcon /> },
  { path: Path.ADMIN_RACES, name: 'Races', icon: <FlagIcon /> },
  { path: Path.ADMIN_POSTS, name: 'Posts', icon: <PostIcon /> },
  { path: Path.ADMIN_PHOTOS, name: 'Photos', icon: <PhotoIcon /> },
  { path: Path.ADMIN_QUESTIONS, name: 'Questions', icon: <QuestionIcon /> },
  { path: Path.ADMIN_FORECAST, name: 'Forecast', icon: <ForecastIcon /> },
  { path: Path.ADMIN_FEEDBACK, name: 'Feedback', icon: <FeedbackIcon /> },
]
const TAB_PATHS = TABS.map((tab) => tab.path)

/**
 * The header for whoever is signed in (`me`): a race lead's has no tabs,
 * which aren't theirs, and a bell for their own races (user, 2026-12-31);
 * neither shows until it's known who's signed in.
 */
function AdminHeader({ me }: { me: SignedIn | null }) {
  const role = me?.role ?? null
  const lead = role === StaffRole.LEAD
  const named = me?.name != null
  const alerts = useMemo(
    () => (role === null ? null : staffAlerts(role, named)),
    [role, named],
  )
  return (
    <header className="site-header admin-header">
      <Link to={Path.ADMIN} className="site-header__logo">
        <img src="/logo.svg" alt="Oak Mountain BMX" width="1474" height="942" />
        <span className="admin-header__word">Admin</span>
      </Link>
      {role !== null && !lead && (
        <nav className={`${SITE_NAV_CLASS} admin-nav`} aria-label="Admin">
          {TABS.map((tab) => (
            <Link key={tab.path} to={tab.path}>
              {tab.icon}
              {tab.name}
            </Link>
          ))}
        </nav>
      )}
      {/* Alerts for the admin, picked like riders' (user, 2026-12-15). */}
      <div className="site-header__actions">
        {/* Loads everything again, for news since the page opened (user, 2026-12-16). */}
        <button
          type="button"
          className="header-round admin-reload"
          aria-label={AdminWords.RELOAD}
          onClick={reloadPage}
        >
          <ReloadIcon />
        </button>
        {alerts !== null && <AlertsBell source={alerts} />}
      </div>
    </header>
  )
}

/** The operator's page: one tab at a time, behind Cloudflare Access. */
export function AdminPage() {
  useAdminApp()
  const path = usePath().replace(/\/+$/, '')
  const [me, setMe] = useState<SignedIn | null>(null)
  const [signIn, setSignIn] = useState<string | null>(null)
  const { reply, error, update } = useTrack()
  const now = useNow()
  const [notice, setNotice] = useState<Notice | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [busy, setBusy] = useState(false)
  // While a race is open over the page, what went wrong shows in it.
  const [sheet, setSheet] = useState<RaceSheetState | null>(null)
  // Each tab starts clean: an open race and the last tab's messages don't
  // follow the operator, whether by the menu or the Back button.
  const [shownPath, setShownPath] = useState(path)
  if (path !== shownPath) {
    setShownPath(path)
    setSheet(null)
    setNotice(null)
    setProblem(null)
  }

  useEffect(() => {
    api.me().then(
      (signedIn) => setMe(signedIn),
      (e) => setSignIn(messageOf(e)),
    )
  }, [])

  // Counted as on the admin pages right now while one's open (user,
  // 2026-12-14); a failure is nobody's problem.
  useEffect(() => {
    const say = () => void api.stillHere().catch(() => {})
    say()
    return whileShown(say)
  }, [])

  const lead = me?.role === StaffRole.LEAD
  const shell = (body: ReactNode) => (
    <div className="admin-app">
      <AdminHeader me={me} />
      <main className="admin">
        <TappedAlert />
        {body}
      </main>
    </div>
  )

  if (signIn) return shell(<Trouble problem={{ text: signIn, reload: true }} />)
  if (me !== null && lead) {
    return shell(
      <>
        <section className="admin-card">
          <h1 className="admin-card__title">{LeadWords.welcome(me.name)}</h1>
        </section>
        <RaceStaffing />
        <NewVolunteers />
      </>,
    )
  }
  if (me === null || reply === null) {
    return shell(<p className="muted">{error ?? 'Loading…'}</p>)
  }

  const tools: AdminTools = {
    reply,
    now,
    today: trackDate(now),
    busy,
    update,
    async change(work) {
      setBusy(true)
      setProblem(null)
      setNotice(null)
      try {
        setNotice(await work())
        return true
      } catch (e) {
        setProblem({ text: messageOf(e), reload: true })
        return false
      } finally {
        setBusy(false)
      }
    },
    refuse(text) {
      setNotice(null)
      setProblem({ text, reload: false })
      return false
    },
    tell(text) {
      setProblem(null)
      setNotice({ text })
    },
  }

  const openSheet = (next: RaceSheetState) => {
    setProblem(null)
    setSheet(next)
  }
  const closeSheet = () => {
    setProblem(null)
    setSheet(null)
  }

  /** One tab; the ones beside it are drawn too while a swipe slides. */
  const tab = (tabPath: string) =>
    tabPath === Path.ADMIN_RACES ? (
      <>
        <RacesTab
          tools={tools}
          sheet={tabPath === path ? sheet : null}
          openSheet={openSheet}
          closeSheet={closeSheet}
          problem={problem}
        />
        {/* For everyone who signs in, race leads too (PLAN item 19). */}
        <RaceStaffing />
        <NewVolunteers />
        <VolunteerSign />
        {/* Who signs in, for the operator alone (PLAN item 20). */}
        {canManagePeople(me.role) && <PeopleSection tools={tools} />}
      </>
    ) : tabPath === Path.ADMIN_POSTS ? (
      <PostsTab tools={tools} />
    ) : tabPath === Path.ADMIN_PHOTOS ? (
      <PhotosTab />
    ) : tabPath === Path.ADMIN_QUESTIONS ? (
      <>
        <TeachMoto tools={tools} />
        <QuestionsTab today={tools.today} />
      </>
    ) : tabPath === Path.ADMIN_FEEDBACK ? (
      <FeedbackTab />
    ) : tabPath === Path.ADMIN_FORECAST ? (
      <ForecastTab tools={tools} />
    ) : (
      <TodayTab tools={tools} />
    )

  return shell(
    <>
      {/* One band (user, 2026-12-20): fence alerts on every tab (D47), the
          site's problems on Today alone (2026-12-17), who's signed in. */}
      <section className="admin-band" aria-label={AdminWords.BAND}>
        <FenceStrip />
        {path === Path.ADMIN && <SiteErrorsFold tools={tools} />}
        <p className="admin__who">Signed in as {me.email}</p>
      </section>
      {/* Pinned to the top of the screen, so a tap far down still shows. */}
      <div className="admin__messages">
        {problem && !sheet && <Trouble problem={problem} />}
        <div role="status" className="message">
          {notice && (
            <p>
              {notice.text}{' '}
              {notice.undo && (
                <button
                  type="button"
                  className="button button--quiet"
                  disabled={busy}
                  onClick={notice.undo}
                >
                  Undo
                </button>
              )}
            </p>
          )}
        </div>
      </div>
      <SwipePages tabs={TAB_PATHS} current={path} render={tab} />
    </>,
  )
}
