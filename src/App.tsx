import { AdminPage } from './pages/AdminPage'
import { ClosuresPage } from './pages/ClosuresPage'
import { FindTrackPage } from './pages/FindTrackPage'
import { HomePage } from './pages/HomePage'
import { Path, usePath } from './navigation'
import { Link } from './router'

function Page({ path }: { path: string }) {
  switch (path) {
    case Path.HOME:
      return <HomePage />
    case Path.FIND:
      return <FindTrackPage />
    case Path.CLOSURES:
      return <ClosuresPage />
    case Path.ADMIN:
      return <AdminPage />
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

export function App() {
  const path = usePath().replace(/\/+$/, '') || Path.HOME
  return (
    <>
      <header className="site-header">
        <Link to={Path.HOME} className="site-header__logo">
          <img
            src="/logo.svg"
            alt="Oak Mountain BMX"
            width="1485"
            height="953"
          />
        </Link>
        <nav className="site-nav" aria-label="Site">
          <Link to={Path.HOME}>Track status</Link>
          <Link to={Path.FIND}>Finding the track</Link>
          <Link to={Path.CLOSURES}>Closure log</Link>
        </nav>
      </header>
      <main>
        <Page path={path} />
      </main>
      <footer className="site-footer">
        <p>Oak Mountain BMX, Oak Mountain State Park, Pelham, Alabama</p>
      </footer>
    </>
  )
}
