import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { useParams, useLocation, Link, Navigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, Compass, PanelLeft } from 'lucide-react'
import { useContent } from '../components/ContentContext.jsx'
import { useProgress } from '../components/ProgressContext.jsx'
import { activities, pathTo, reviewStep } from '../data/journey.js'
import { Block } from '../components/Lesson.jsx'
import SqlPlayground, { Challenge } from '../components/SqlPlayground.jsx'
import { Exercise } from '../components/PyPlayground.jsx'
import { useJourney } from './Journey.jsx'
import { NotFound } from '../Site.jsx'
import SuccessMark from './SuccessMark.jsx'
import Practice from './Practice.jsx'

export default function Workspace() {
  const { topicId } = useParams(),
    loc = useLocation()
  const content = useContent(),
    j = useJourney(),
    { isDone } = useProgress()
  const t = content.topics.find((t) => t.id === topicId)
  const outlineRef = useRef(null)
  const [outline, toggle] = useState(() => window.matchMedia('(min-width:940px)').matches)
  useEffect(() => {
    const desktop = window.matchMedia('(min-width:940px)')
    const adjust = () => toggle(desktop.matches)
    desktop.addEventListener('change', adjust)
    return () => desktop.removeEventListener('change', adjust)
  }, [])
  useEffect(() => {
    const panel = outlineRef.current
    const current = panel?.querySelector('[aria-current="step"]')
    if (!current) return
    const item = current.getBoundingClientRect()
    const bounds = panel.getBoundingClientRect()
    if (item.top < bounds.top || item.bottom > bounds.bottom) {
      panel.scrollTop += item.top - bounds.top - (panel.clientHeight - item.height) / 2
    }
  }, [outline, topicId, loc.hash])
  if (!t) return <NotFound />
  const list = activities(content, t)
  if (!list.length)
    return (
      <p>
        This course has no activities. <Link to="/courses">Choose another course</Link>
      </p>
    )
  let hash = loc.hash.slice(1)
  try {
    hash = decodeURIComponent(hash)
  } catch {
    /* malformed links use the first available activity */
  }
  const last = j.positions[j.last]
  const chosen = hash || (last?.topic === topicId && !last.finished ? last.id : null)
  const review = j.skills.find((s) => 'review-' + s.id === chosen && t.quiz.some((q) => q.id === s.id))
  if (chosen?.startsWith('review-') && !review)
    return (
      <p role="status">
        This review is unavailable. <Link to="/review">Check your reviews</Link>
      </p>
    )
  const assignedReview = j.plan?.steps.find(
    (s) => s.topic === topicId && s.id === chosen && s.type === 'Review',
  )
  const previousReview = j.positions[topicId + '/' + chosen]
  const a = review
    ? assignedReview || {
        ...reviewStep(t, review),
        dueAt: review.due ? review.dueAt : previousReview?.dueAt || review.dueAt,
      }
    : list.find((a) => a.id === chosen) || (!hash && list.find((a) => !isDone(a.id))) || list[0]
  if (!hash) return <Navigate replace to={pathTo(a)} />
  const planned =
    new URLSearchParams(loc.search).get('from') === 'today' && j.plan?.steps.some((s) => s.key === a.key)
  const route = planned ? j.plan.steps : list
  const index = route.findIndex((x) => x.key === a.key)
  const next =
    review && !planned
      ? null
      : planned
        ? route.slice(index + 1).find((x) => !x.done) || route.find((x) => !x.done && x.key !== a.key)
        : route[index + 1]
  const p = j.positions[a.key] || {}
  const graded = ['Quiz', 'Review'].includes(a.type)
  const complete = (graded ? p.summary : isDone(a.id)) && !j.problem && !j.busy
  const back = planned ? '/' : review ? '/review' : '/courses'
  return (
    <div className="studio">
      <div className="row">
        <Link to={back}>
          <ArrowLeft />
          {planned ? 'Today’s plan' : review ? 'Reviews' : 'All courses'}
        </Link>
        <button
          className="quiet"
          aria-controls={outline ? 'course-outline' : undefined}
          aria-expanded={outline}
          onClick={() => toggle(!outline)}
        >
          <PanelLeft />
          Course outline
        </button>
        {index >= 0 && (
          <span className="counter">
            Activity {index + 1} of {route.length}
          </span>
        )}
      </div>
      <h1>{t.title}</h1>
      {hash && a.id !== hash && <p role="status">This activity is unavailable. Showing the first lesson.</p>}
      <div className={'stage ' + (outline ? 'with-outline' : '')}>
        {outline && (
          <nav ref={outlineRef} id="course-outline" aria-label="Course outline" className="outline">
            {list.map((s, i) => (
              <Link
                key={s.key}
                to={pathTo(s, planned && route.some((z) => z.key === s.key))}
                aria-current={a.key === s.key ? 'step' : undefined}
                onClick={() => {
                  if (innerWidth < 940) toggle(false)
                }}
              >
                <span>
                  {(s.type === 'Quiz' ? j.positions[s.key]?.finished : isDone(s.id)) ? <Check /> : i + 1}
                </span>
                {s.title}
              </Link>
            ))}
          </nav>
        )}
        <div className="desk">
          <Activity key={a.key} a={a} t={t} p={p} />
          {complete && (
            <div className="row next-row">
              {next ? (
                <>
                  <div>
                    <small>Up next · {next.minutes} min</small>
                    <strong>{next.title}</strong>
                  </div>
                  <Link className="primary" to={pathTo(next, planned)}>
                    Next activity <ArrowRight />
                  </Link>
                </>
              ) : (
                <>
                  <strong>
                    {planned
                      ? 'You’ve finished today’s plan'
                      : review
                        ? 'Review finished'
                        : 'End of this sequence'}
                  </strong>
                  <Link className="primary" to={back}>
                    {planned ? 'Back to today' : review ? 'Back to reviews' : 'View all courses'}
                  </Link>
                </>
              )}
            </div>
          )}
          {t.aside?.terms?.length > 0 && (
            <details className="terms">
              <summary>Key terms</summary>
              <dl>
                {t.aside.terms.map(([word, def]) => (
                  <div key={word}>
                    <dt>{word}</dt>
                    <dd>{def}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
        </div>
      </div>
    </div>
  )
}
function Activity({ a, t, p }) {
  const { save } = useJourney()
  const { complete, isDone } = useProgress()
  const content = useContent()
  const done = isDone(a.id)
  const initiallyDone = useRef(done)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const timer = useRef(),
    latest = useRef()
  const lesson = ['Lesson', 'Project'].includes(a.type)
  const practice = a.type === 'Quiz' || a.type === 'Review'
  const stale = p.version && p.version !== content.contentVersion
  const newReview = a.type === 'Review' && a.dueAt !== p.dueAt
  // Establish the initial save state before showing interactive quiz controls.
  useLayoutEffect(() => {
    save(a, {
      version: content.contentVersion,
      title: a.title,
      ...(stale || newReview
        ? {
            attempt: null,
            answers: {},
            index: 0,
            summary: false,
            section: 0,
            finished: false,
            dueAt: a.dueAt,
          }
        : {}),
    })
    return () => {
      clearTimeout(timer.current)
      if (latest.current != null) save(a, { draft: latest.current })
    }
  }, [])
  useEffect(() => {
    if (done && !p.finished && !practice) save(a, {}, true)
  }, [done])
  function saveDraft(draft) {
    latest.current = draft
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      save(a, { draft })
      latest.current = null
    }, 500)
  }
  async function finish() {
    setPending(true)
    const ok = await complete(a.id)
    if (ok) save(a, {}, true)
    setPending(false)
    setError(!ok)
  }
  if (stale || newReview) return <p role="status">Loading the latest activity…</p>
  if (practice) return <Practice key={String(p.index || 0) + '-' + Boolean(p.summary)} a={a} t={t} />
  const sections = []
  if (lesson)
    for (const block of a.item.blocks) {
      if (!sections.length || block.h) sections.push([])
      sections.at(-1).push(block)
    }
  const section = Math.min(p.section || 0, sections.length - 1)
  const go = (n) => {
    save(a, { section: n })
    window.scrollTo(0, 0)
  }
  return (
    <>
      <div className="row">
        <span className="eyeline">
          {a.type} · {a.minutes} min
        </span>
        {done && (
          <span className="coach-tag" role="status">
            <SuccessMark animate={!initiallyDone.current} />
            Completed
          </span>
        )}
      </div>
      {lesson && (
        <article className="reading">
          <h2>{a.title}</h2>
          {sections.length > 1 && (
            <small>
              Section {section + 1} of {sections.length}
            </small>
          )}
          <div className="lesson-body">
            {sections[section]?.map((block, i) => (
              <Block key={i} block={block} />
            ))}
          </div>
          <div className="actions">
            {section > 0 && (
              <button className="secondary" onClick={() => go(section - 1)}>
                Previous section
              </button>
            )}
            {section < sections.length - 1 ? (
              <button className="primary" onClick={() => go(section + 1)}>
                Next section <ArrowRight />
              </button>
            ) : (
              !done && (
                <button className="primary" disabled={pending} onClick={finish}>
                  Mark complete <Check />
                </button>
              )
            )}
          </div>
        </article>
      )}
      {a.type === 'Interview' && (
        <>
          <h2>{a.item.q}</h2>
          {done ? (
            <p>{a.item.a}</p>
          ) : (
            <button className="primary" disabled={pending} onClick={finish}>
              Show model answer
            </button>
          )}
        </>
      )}
      {a.type === 'SQL' && (
        <>
          <Challenge ch={a.item} draft={p.draft} saveDraft={saveDraft} />
          <details>
            <summary>Schema and free SQL playground</summary>
            <SqlPlayground freeOnly />
          </details>
        </>
      )}
      {a.type === 'Python' && (
        <>
          <p>
            Use the pandas DataFrame <code>df</code> with city, month and sales columns.
          </p>
          <Exercise ex={a.item} draft={p.draft} saveDraft={saveDraft} preamble={content.python.preamble} />
        </>
      )}
      {error && <p role="alert">Unable to save. Please try again.</p>}
      {t.aside?.tip && (
        <div className="coach-tip">
          <Compass />
          <div>
            <strong>Study tip</strong>
            <p>{t.aside.tip}</p>
          </div>
        </div>
      )}
    </>
  )
}
