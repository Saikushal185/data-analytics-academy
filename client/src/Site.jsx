import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Link, Route, useLocation } from 'react-router-dom'
import { metadata } from './data/metadata.js'
import { useContent } from './components/ContentContext.jsx'

const preferences = createContext(null)
const consentKey = 'daa-study-counts'
const countsKey = 'daa-study-totals'
const contact = import.meta.env.VITE_CONTACT_EMAIL
function readChoice() {
  const value = localStorage.getItem(consentKey)
  return value === 'allow' || value === 'essential' ? value : null
}
function totals() {
  try {
    const { courses = 0, reviews = 0 } = JSON.parse(localStorage.getItem(countsKey) || '{}')
    if (Number.isSafeInteger(courses) && Number.isSafeInteger(reviews)) return { courses, reviews }
  } catch {
    /* A damaged local record can be safely replaced. */
  }
  return { courses: 0, reviews: 0 }
}

function setMeta(attribute, key, value) {
  let el = document.head.querySelector('meta[' + attribute + '="' + key + '"]')
  if (!value) return el?.remove()
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attribute, key)
    document.head.append(el)
  }
  el.content = value
}
function usePageHead(path) {
  const { topics } = useContent()
  useEffect(() => {
    const { title, description, privatePage } = metadata(path, topics)
    const url = privatePage ? null : (__SITE_ORIGIN__ || location.origin) + path
    document.title = title
    setMeta('name', 'description', description)
    setMeta('name', 'robots', __PUBLIC_BUILD__ && !privatePage ? 'index, follow' : 'noindex')
    setMeta('property', 'og:title', title)
    setMeta('property', 'og:description', description)
    setMeta('property', 'og:image', (__SITE_ORIGIN__ || location.origin) + '/social.png')
    setMeta('property', 'og:url', url)
    let canonical = document.head.querySelector('link[rel=canonical]')
    if (!url) return canonical?.remove()
    if (!canonical) {
      canonical = document.createElement('link')
      canonical.rel = 'canonical'
      document.head.append(canonical)
    }
    canonical.href = url
  }, [path, topics])
}

export function Site({ children }) {
  const path = useLocation().pathname.replace(/\/+$/, '') || '/'
  usePageHead(path)
  const { topics } = useContent()
  const [choice, setChoice] = useState(readChoice)
  const [error, setError] = useState(false)
  const previous = useRef()
  useEffect(() => {
    function sync() {
      setChoice(readChoice())
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  useEffect(() => {
    if (path === previous.current) return
    previous.current = path
    if (readChoice() !== 'allow') return
    const kind =
      path === '/review' ? 'reviews' : topics.some((t) => path === '/topic/' + t.id) ? 'courses' : null
    if (!kind) return
    const values = totals()
    values[kind]++
    try {
      localStorage.setItem(countsKey, JSON.stringify(values))
    } catch {
      /* optional */
    }
  }, [path, topics])
  function choose(value) {
    try {
      if (value === 'essential') localStorage.removeItem(countsKey)
      localStorage.setItem(consentKey, value)
      setChoice(value)
      setError(false)
    } catch {
      setError(true)
    }
  }
  return <preferences.Provider value={{ choice, choose, error }}>{children}</preferences.Provider>
}

function Choices() {
  const { choice, choose, error } = useContext(preferences)
  return (
    <>
      <div className="storage-controls" role="group" aria-label="Optional study counts">
        <button aria-pressed={choice === 'essential'} onClick={() => choose('essential')}>
          Essential only
        </button>
        <button aria-pressed={choice === 'allow'} onClick={() => choose('allow')}>
          Allow analytics
        </button>
      </div>
      {error && <p role="alert">Could not save this choice. Check browser storage and try again.</p>}
    </>
  )
}

export function SiteFooter() {
  const { choice } = useContext(preferences)
  const { pathname } = useLocation()
  return (
    <footer className="site-footer">
      {!choice && !/^\/cookies\/?$/.test(pathname) && (
        <section className="storage-note" aria-label="Browser storage">
          <div>
            <strong>Study counts on this device</strong>
            <p>
              We save your preferences and progress. You can also count course and review visits in this
              browser. Optional counts stay on this device. <Link to="/cookies">Storage details</Link>
            </p>
          </div>
          <Choices />
        </section>
      )}
      <nav aria-label="Site information">
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms of use</Link>
        <Link to="/cookies">Cookies and storage</Link>
        {contact && <a href={'mailto:' + contact}>Contact</a>}
      </nav>
    </footer>
  )
}

function Privacy() {
  const { coachCloudEnabled, courseCloudEnabled } = useContent()
  return (
    <article className="info-page">
      <h1>Privacy</h1>
      <p>
        You can study as a guest. Your plan, drafts and course progress stay in this browser. Guest quiz
        coaching uses temporary sessions on the academy server.
      </p>
      <h2>When you sign in</h2>
      <p>
        The academy stores your email, a password hash, profile settings, study plan, saved work, course
        history, quiz attempts, reviews and custom courses on the server so you can continue across devices.
      </p>
      <h2>Code and AI tools</h2>
      <p>
        SQL runs on the academy server against practice data. Python runs in the browser and downloads its
        runtime from jsDelivr, which receives your browser’s network request.
      </p>
      <p>
        The tutor and course generator send prompts to the academy server for processing. Keep personal
        information, passwords and confidential data out of prompts and exercises.
      </p>
      {courseCloudEnabled && (
        <p>
          If the local model cannot create your course, the generator may send your requested topic to Google
          Gemini or xAI Grok.
        </p>
      )}
      <p>
        {coachCloudEnabled
          ? 'Practice generation can use a cloud provider if the local model is unavailable. For custom courses, you control this permission in the quiz.'
          : 'Cloud fallback for adaptive practice is off on this installation.'}
      </p>
      <h2>Removing your data</h2>
      <p>
        To remove your account and its saved progress, sign in, open <Link to="/settings">Settings</Link> and
        choose Delete account. Clear site data separately on each device to remove browser copies and guest
        work. <Link to="/cookies">Manage browser storage</Link>.
      </p>
      {contact && (
        <p>
          For privacy requests, email <a href={'mailto:' + contact}>{contact}</a>.
        </p>
      )}
    </article>
  )
}
function Terms() {
  return (
    <article className="info-page">
      <h1>Terms of use</h1>
      <p>
        Use the academy for learning and practice. Guest study is available without an account. Sign in to
        save progress across devices.
      </p>
      <h2>Practice responsibly</h2>
      <p>
        Use sample data or material you have permission to share. Keep your sign-in details private. Do not
        interfere with the service or access another learner’s account.
      </p>
      <h2>Review generated answers</h2>
      <p>
        AI explanations and generated questions can contain mistakes. Check them against the lesson and test
        code on practice data before using it elsewhere. Skill indicators describe performance in the academy
        and do not confer a professional qualification.
      </p>
      <h2>Leaving the academy</h2>
      <p>
        You can stop at any time. Our <Link to="/privacy">privacy page</Link> explains how to remove your
        account and browser data.
      </p>
    </article>
  )
}
function Storage() {
  const { choice } = useContext(preferences)
  const counts = choice === 'allow' ? totals() : null
  return (
    <article className="info-page">
      <h1>Cookies and storage</h1>
      <p>
        The academy uses browser storage for sign-in, theme, navigation, guest work, recent courses and study
        streaks. It caches public lessons and app files for offline reading. These features use local storage
        and browser caches instead of advertising cookies.
      </p>
      <h2>Optional study counts</h2>
      <p>
        Count visits to courses and review on this browser across all users. Only two numbers are saved,
        without names, lesson titles or timestamps. They stay on this device until cleared. Choosing Essential
        only deletes both counts.
      </p>
      <Choices />
      <p className="choice-state" role="status">
        {counts
          ? 'Counting on this device. Course visits · ' +
            counts.courses +
            ' / Review visits · ' +
            counts.reviews
          : choice
            ? 'Essential only. Optional counts are off.'
            : 'Optional counts are off until you choose to allow them.'}
      </p>
      <h2>Clear this device</h2>
      <p>
        Clear site data for this address in your browser settings. This signs you out and removes unsynced
        guest work, preferences, optional counts and cached lessons. Your saved account remains available when
        you sign back in.
      </p>
    </article>
  )
}
export function NotFound() {
  return (
    <section className="info-page">
      <p className="eyeline">404</p>
      <h1>Page not found</h1>
      <p>
        Check the address or choose a course to continue. For a personal course, sign in with the account that
        created it.
      </p>
      <div className="actions">
        <Link to="/courses" className="primary">
          Browse courses
        </Link>{' '}
        <Link to="/">My journey</Link>
      </div>
    </section>
  )
}
export const siteRoutes = (
  <>
    <Route path="/privacy" element={<Privacy />} />
    <Route path="/terms" element={<Terms />} />
    <Route path="/cookies" element={<Storage />} />
    <Route path="*" element={<NotFound />} />
  </>
)
