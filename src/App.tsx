import type { ReactNode } from 'react'
import { VOLUNTEER_LINK } from './pages/volunteerWords'
import { TRACK_ADDRESS } from '../shared/place'
import { VersionPlate } from './components/VersionPlate'
import { HolidaySky } from './components/HolidayScene'
import { useAppUpdate } from './appUpdate'
import { AlertsBell } from './components/AlertsBell'
import { TappedAlert } from './components/TappedAlert'
import { TrackPhotos } from './components/TrackPhotos'
import { FeedbackButton } from './components/Feedback'
import { AskMoto } from './components/AskMoto'
import { WhatsNew } from './components/WhatsNew'
import {
  LogIcon,
  MapIcon,
  PodiumIcon,
  ScheduleIcon,
  StatusIcon,
} from './components/icons'
import { AdminPage } from './pages/AdminPage'
import { ClosuresPage } from './pages/ClosuresPage'
import { FindTrackPage } from './pages/FindTrackPage'
import { HomePage } from './pages/HomePage'
import { PrivacyPage } from './pages/PrivacyPage'
import { RiderPointsPage } from './pages/RiderPointsPage'
import { SchedulePage } from './pages/SchedulePage'
import { VolunteerPage } from './pages/VolunteerPage'
import { Path, SITE_NAV_CLASS, isAdminPath, usePath } from './navigation'
import { Link } from './router'
import { SwipePages } from './SwipePages'

function Page({ path }: { path: string }) {
  switch (path) {
    case Path.HOME:
      return <HomePage />
    case Path.SCHEDULE:
      return <SchedulePage />
    case Path.RIDERS:
      return <RiderPointsPage />
    case Path.FIND:
      return <FindTrackPage />
    case Path.CLOSURES:
      return <ClosuresPage />
    case Path.PRIVACY:
      return <PrivacyPage />
    case Path.VOLUNTEER:
      return <VolunteerPage />
    default:
      return (
        <div className="page">
          <h1>Page not found</h1>
          <p>
            <Link to={Path.HOME}>See the track status</Link>
          </p>
        </div>
      )
  }
}

const PAGES: { path: string; name: string; icon: ReactNode }[] = [
  { path: Path.HOME, name: 'Track status', icon: <StatusIcon /> },
  { path: Path.SCHEDULE, name: 'Race schedule', icon: <ScheduleIcon /> },
  { path: Path.RIDERS, name: 'Rider points', icon: <PodiumIcon /> },
  { path: Path.FIND, name: 'Finding the track', icon: <MapIcon /> },
  { path: Path.CLOSURES, name: 'Closure log', icon: <LogIcon /> },
]
const PAGE_PATHS = PAGES.map((page) => page.path)

export function App() {
  const path = usePath().replace(/\/+$/, '') || Path.HOME
  // On every page, the admin's too.
  useAppUpdate()
  // The admin has its own header and menu.
  if (isAdminPath(path)) return <AdminPage />
  return <RiderSite path={path} />
}

function RiderSite({ path }: { path: string }) {
  return (
    <WhatsNew>
      {(whatsNew) => (
        <>
          <header className="site-header">
            <Link to={Path.HOME} className="site-header__logo">
              <img
                src="/logo.svg"
                alt="Oak Mountain BMX"
                width="1474"
                height="942"
              />
            </Link>
            <nav className={SITE_NAV_CLASS} aria-label="Site">
              {PAGES.map((page) => (
                <Link key={page.path} to={page.path}>
                  {page.icon}
                  {page.name}
                </Link>
              ))}
            </nav>
            {/* Feedback is easy to see, at the top of every page (user,
                2026-12-13); the track photos sit beside it, when there are
                any (user, 2026-12-18). */}
            <div className="site-header__actions">
              <TrackPhotos />
              <FeedbackButton page={path} />
              {/* The volunteer page asks for the app in its own step
                  (user, 2027-01-01). */}
              <AlertsBell quiet={path === Path.VOLUNTEER} />
            </div>
          </header>
          <HolidaySky path={path} />
          <main>
            <TappedAlert />
            {whatsNew.notice}
            <SwipePages
              tabs={PAGE_PATHS}
              current={path}
              render={(page) => <Page path={page} />}
            />
          </main>
          <footer className="site-footer">
            <p>{TRACK_ADDRESS}</p>
            <p>{whatsNew.link}</p>
            <p>
              <FeedbackButton page={path} inWords />
            </p>
            <p>
              <Link to={Path.VOLUNTEER} className="site-footer__link">
                {VOLUNTEER_LINK}
              </Link>
            </p>
            <p>
              <Link to={Path.PRIVACY} className="site-footer__link">
                Privacy
              </Link>
            </p>
            <VersionPlate />
          </footer>
          {/* Moto's bubbles covered the sign-up (user, 2027-01-01: "Moto
              probably doesn't even need to show up on this particular
              screen"). */}
          {path !== Path.VOLUNTEER && <AskMoto />}
          {whatsNew.sheet}
        </>
      )}
    </WhatsNew>
  )
}
