import { useEffect, useState, useRef } from 'react'
import { Link, NavLink, Routes, Route, useLocation, useNavigate, Navigate } from 'react-router-dom'
import {
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  LibraryBig,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Monitor,
  Moon,
  Search as Magnifier,
  Settings2,
  Sun,
  X,
  RotateCcw,
  Compass,
} from 'lucide-react'
import { useAuth } from '../components/AuthContext.jsx'
import { useContent } from '../components/ContentContext.jsx'
import { useProgress } from '../components/ProgressContext.jsx'
import { useTheme } from '../components/ThemeContext.jsx'
import { useStats } from '../components/StatsContext.jsx'
import { SiteFooter, siteRoutes } from '../Site.jsx'
import Journey, { useJourney } from './Journey.jsx'
import Today, { Preferences, CourseList } from './Today.jsx'
import Workspace from './Workspace.jsx'
import SearchBox from '../components/SearchBox.jsx'
import Tutor from '../components/Tutor.jsx'
import Login from '../pages/Login.jsx'
import Dashboard from '../pages/Dashboard.jsx'
import Settings from '../pages/Settings.jsx'
import Review from '../pages/Review.jsx'
import Reference from '../pages/Reference.jsx'
import Search from '../pages/Search.jsx'
import GenerateForm from '../components/GenerateForm.jsx'

export default function Academy() {
  return (
    <div className="academy">
      <Journey>
        <Shell />
      </Journey>
    </div>
  )
}
const links = [
  ['/', 'My journey', CalendarDays],
  ['/courses', 'Courses', LibraryBig],
  ['/review', 'Review', RotateCcw],
  ['/dashboard', 'Progress', ChartNoAxesCombined],
  ['/reference', 'Reference', BookOpen],
]
const sidebarKey = 'daa-sidebar-collapsed'

function Shell() {
  const { email, logout, isAuthed } = useAuth()
  const { stats } = useStats()
  const { busy, skills, problem } = useJourney()
  const { theme, cycle } = useTheme()
  const loc = useLocation(),
    navigate = useNavigate()
  const [open, toggle] = useState(false)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(sidebarKey) === 'true')
  function toggleDesktop() {
    setCollapsed(!collapsed)
    localStorage.setItem(sidebarKey, String(!collapsed))
  }
  const menu = useRef(),
    close = useRef()
  const Theme = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor
  useEffect(() => {
    toggle(false)
    window.scrollTo(0, 0)
  }, [loc.pathname, loc.hash, loc.search])
  useEffect(() => {
    if (!open) return
    close.current?.focus({ preventScroll: true })
    const escape = (e) => {
      if (e.key === 'Escape') toggle(false)
    }
    const resize = () => {
      if (innerWidth > 1080) toggle(false)
    }
    window.addEventListener('resize', resize)
    window.addEventListener('keydown', escape)
    return () => {
      window.removeEventListener('resize', resize)
      if (document.activeElement === document.body || document.activeElement?.closest('.sidenav')) {
        menu.current?.focus({ preventScroll: true })
      }
      window.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div className={collapsed ? 'frame sidebar-closed' : 'frame'}>
      <a
        className="jump"
        tabIndex={open ? -1 : 0}
        href="#academy-content"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('academy-content').focus()
        }}
      >
        Skip to content
      </a>
      {open && (
        <button aria-label="Dismiss menu" tabIndex={-1} className="shade" onClick={() => toggle(false)} />
      )}
      <aside id="academy-sidebar" className={'sidenav ' + (open ? 'shown' : '')}>
        <div className="row">
          <Link className="wordmark" to="/" onClick={() => toggle(false)}>
            <Logo />
            <span>
              Data Analytics
              <br />
              Academy
            </span>
          </Link>
          <button ref={close} className="mobile icon" aria-label="Close menu" onClick={() => toggle(false)}>
            <X />
          </button>
        </div>
        <div className="nav-scroll">
          <nav aria-label="Academy">
            {links.map(([url, name, Icon]) => (
              <NavLink
                key={url}
                to={url}
                onClick={() => toggle(false)}
                className={({ isActive }) =>
                  isActive || (url === '/courses' && loc.pathname.startsWith('/topic/')) ? 'here' : ''
                }
              >
                <Icon />
                {name}
                {url === '/review' && skills.some((s) => s.due) && (
                  <small>{skills.filter((s) => s.due).length}</small>
                )}
              </NavLink>
            ))}
          </nav>
          <div className="navfoot">
            <button
              onClick={() => {
                toggle(false)
                window.dispatchEvent(new Event('academy-tutor'))
              }}
            >
              <Compass />
              AI tutor
            </button>
            <NavLink
              className={({ isActive }) => (isActive ? 'here' : '')}
              to="/settings"
              onClick={() => toggle(false)}
            >
              <Settings2 />
              Settings
            </NavLink>
            {isAuthed ? (
              <>
                <span className="identity">{stats?.displayName || email}</span>
                <button
                  onClick={() => {
                    logout()
                    navigate('/')
                  }}
                >
                  <LogOut />
                  Sign out
                </button>
              </>
            ) : (
              <SignIn onClick={() => toggle(false)} />
            )}
          </div>
        </div>
      </aside>
      <div className="surface" inert={open ? '' : undefined}>
        <header className="mast">
          <button
            className="desktop-toggle icon"
            aria-controls="academy-sidebar"
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Open sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Open sidebar' : 'Collapse sidebar'}
            onClick={toggleDesktop}
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
          <button
            className="mobile icon"
            aria-label="Open menu"
            aria-controls="academy-sidebar"
            aria-expanded={open}
            ref={menu}
            onClick={() => toggle(true)}
          >
            <Menu />
          </button>
          <div className="find">
            <Magnifier />
            <SearchBox />
          </div>
          <span role="status" className="save-state">
            {problem ? 'Pending' : busy ? 'Saving…' : isAuthed ? 'Saved' : 'Guest'}
          </span>
          <button className="icon" onClick={cycle} aria-label={'Theme, ' + theme} title={'Theme · ' + theme}>
            <Theme />
          </button>
          {isAuthed ? (
            <Link className="avatar" to="/settings" aria-label="Account settings">
              {(stats?.displayName || email).slice(0, 1).toUpperCase()}
            </Link>
          ) : (
            <SignIn />
          )}
        </header>
        <main id="academy-content" tabIndex={-1}>
          <Routes>
            <Route path="/" element={<Today />} />
            <Route path="/courses" element={<Courses />} />
            <Route path="/topic/:topicId" element={<Workspace />} />
            <Route path="/settings" element={<PreferencesPage />} />
            <Route path="/login" element={isAuthed ? <Navigate to="/" replace /> : <Login />} />
            <Route path="/search" element={<Search />} />
            <Route path="/reference" element={<Reference />} />
            <Route path="/review" element={<Review />} />
            <Route path="/dashboard" element={<Progress />} />
            {siteRoutes}
          </Routes>
        </main>
        <Tutor />
        <SiteFooter />
      </div>
    </div>
  )
}
export function Logo() {
  return (
    <svg width="36" height="36" viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <rect width="36" height="36" rx="9" fill="currentColor" />
      <path d="M7 26V16l6-4v14zm8 0V11l6-4v19zm8 0V16l6-4v14z" fill="var(--ink-on)" />
    </svg>
  )
}
function SignIn({ onClick }) {
  const l = useLocation()
  return (
    <Link className="signin" onClick={onClick} to="/login" state={{ from: l.pathname + l.search + l.hash }}>
      Sign in
    </Link>
  )
}
function Progress() {
  const { plan, skills } = useJourney()
  const { isAuthed } = useAuth()
  const { coachEnabled } = useContent()
  return (
    <>
      {isAuthed && (
        <div className="strip">
          {plan && (
            <Link to="/">
              Today · {plan.steps.filter((s) => s.done).length} of {plan.steps.length} activities
            </Link>
          )}
          {coachEnabled && (
            <Link to="/review">Verified skills · {skills.filter((s) => s.verifiedAt).length}</Link>
          )}
        </div>
      )}
      <Dashboard />
    </>
  )
}
function PreferencesPage() {
  const { isAuthed } = useAuth()
  const { reset } = useProgress()
  const { update } = useJourney()
  return (
    <>
      <h1>Settings</h1>
      <div className="settings-layout">
        <div>
          <Preferences />
          <button
            className="btn"
            onClick={async () => {
              if (confirm('Reset course completion and your saved positions? Coach records will remain.')) {
                if (await reset()) update((s) => ({ ...s, last: null, positions: {}, plan: null }))
              }
            }}
          >
            Reset progress
          </button>
        </div>
        {isAuthed ? (
          <Settings />
        ) : (
          <p className="topic-blurb">
            Guest settings stay on this device. <SignIn /> to sync your plan.
          </p>
        )}
      </div>
    </>
  )
}
function Courses() {
  const { isAuthed } = useAuth()
  const content = useContent()
  async function discard(t) {
    if (!confirm('Delete ' + t.title + ' and its progress? This cannot be undone.')) return
    try {
      await content.deleteCustomTopic(t)
      window.location.reload()
    } catch (e) {
      alert(e.message)
    }
  }
  return (
    <>
      <div className="row">
        <h1>Courses</h1>
        {isAuthed && <GenerateForm />}
      </div>
      <p className="lead">Choose a course to open its outline and continue learning.</p>
      <CourseList onDelete={discard} />
    </>
  )
}
