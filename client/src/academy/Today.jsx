import { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  ArrowLeftRight,
  Clock3,
  Compass,
  SlidersHorizontal,
  Check,
  CalendarClock,
  ChevronRight,
  BookOpen,
  Code2,
  Database,
  ChartSpline,
  Table2,
  ChartColumn,
  Presentation,
  Network,
  GitBranch,
  Trash2,
  X,
} from 'lucide-react'
import { useJourney } from './Journey.jsx'
import { useAuth } from '../components/AuthContext.jsx'
import { useContent } from '../components/ContentContext.jsx'
import { useProgress } from '../components/ProgressContext.jsx'
import { api } from '../api.js'
import { suggest, studyDay, buildPlan, pathTo } from '../data/journey.js'
import { topicProgress } from '../data/items.js'

const icons = {
  sql: Database,
  python: Code2,
  stats: ChartSpline,
  dataviz: ChartColumn,
  excel: Table2,
  business: Presentation,
  modeling: Network,
  giteng: GitBranch,
}
function Dialog({ title, close, children }) {
  const ref = useRef()
  useEffect(() => {
    const el = ref.current
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <div className="row">
        <h2>{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}

export function Preferences({ close }) {
  const { profile, update, busy, problem } = useJourney()
  const { topics } = useContent()
  const [draft, set] = useState(profile)
  const change = (key) => (e) => set({ ...draft, [key]: e.target.value })
  const [saved, notify] = useState(false)
  function submit(e) {
    e.preventDefault()
    update((s) => ({
      ...s,
      profile: { ...draft, minutes: Number(draft.minutes), status: 'ready' },
      plan: s.plan?.steps.some((a) => a.done) ? s.plan : null,
    }))
    notify(true)
    close?.()
  }
  return (
    <form className="pref" onSubmit={submit} onChange={() => notify(false)}>
      {!close && <h2>Learning preferences</h2>}
      <label>
        Learning goal
        <select value={draft.goal} onChange={change('goal')}>
          {[
            'Build core skills',
            'Prepare for interviews',
            'Tell stories with data',
            'Work with real datasets',
          ].map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </label>
      <div className="pair">
        <label>
          Experience
          <select value={draft.level} onChange={change('level')}>
            {['Beginner', 'Intermediate', 'Advanced'].map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
        <label>
          Minutes per day
          <input
            type="number"
            required
            min="5"
            max="180"
            value={draft.minutes}
            onChange={change('minutes')}
          />
        </label>
      </div>
      <fieldset>
        <legend>Preferred topics</legend>
        {topics.map((t) => (
          <label key={t.id}>
            <input
              type="checkbox"
              checked={draft.topics.includes(t.id)}
              onChange={(e) =>
                set({
                  ...draft,
                  topics: e.target.checked
                    ? [...draft.topics, t.id]
                    : draft.topics.filter((id) => id !== t.id),
                })
              }
            />
            {t.title}
          </label>
        ))}
      </fieldset>
      <div className="row">
        <button className="primary">{close ? 'Build my plan' : 'Save preferences'}</button>
        {saved && <span role="status">{problem ? 'Preferences pending' : busy ? 'Saving preferences…' : 'Preferences updated'}</span>}
        {close && (
          <button type="button" className="quiet" onClick={close}>
            Skip for now
          </button>
        )}
      </div>
    </form>
  )
}

export function CourseList({ limit, onDelete }) {
  const content = useContent()
  const { isDone } = useProgress()
  const { positions, last, profile } = useJourney()
  const score = (t) =>
    t.id === positions[last]?.topic
      ? 3
      : profile.topics.includes(t.id)
        ? 2
        : !profile.topics.length && t.id === 'dataviz'
          ? 1
          : 0
  const courses = [...content.topics].sort((a, b) => score(b) - score(a)).slice(0, limit)
  return (
    <div className="catalog">
      {courses.map((t) => {
        const progress = topicProgress(content, t.id, isDone)
        const Icon = icons[t.id] || BookOpen
        const pos = positions[last]?.topic === t.id ? positions[last] : null
        return (
          <div key={t.id} className="course-line">
            <Link to={pos && !pos.finished ? pathTo(pos) : '/topic/' + t.id}>
              <span className="symbol">
                <Icon />
              </span>
              <span>
                <strong>{t.title}</strong>
                <small>
                  {t.lessons.length} lessons · {t.quiz?.length || 0} quiz questions
                </small>
              </span>
              <span className="course-bar">
                <progress aria-label="Course completion" max="100" value={progress.pct} />
                {progress.pct}%
              </span>
              <ChevronRight />
            </Link>
            {t.isCustom && onDelete && (
              <button className="icon" aria-label={'Delete ' + t.title} onClick={() => onDelete(t)}>
                <Trash2 />
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}

function Landscape() {
  return (
    <svg className="terrain" viewBox="0 0 600 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <pattern id="dots" width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="3" cy="3" r=".9" fill="#a0e0c5" opacity=".28" />
        </pattern>
      </defs>
      <rect width="600" height="240" fill="url(#dots)" />
      <circle cx="450" cy="78" r="41" fill="#f4cf81" />
      {Array.from({ length: 28 }, (_, i) => (
        <path
          key={i}
          transform={'translate(0 ' + i * 5 + ')'}
          d="M-20 160 C70 163 127 52 204 76 S312 150 384 109 S512 4 640 36"
          fill="none"
          stroke="#72c5ac"
          strokeWidth="1.2"
          opacity=".48"
        />
      ))}
      <path d="M-20 242C68 173 115 205 206 151S332 27 394 112S484 166 612 57V260H0Z" fill="#0d514c" />
      {Array.from({ length: 20 }, (_, i) => (
        <path
          key={i}
          transform={'translate(0 ' + i * 6 + ')'}
          d="M-20 242C68 173 115 205 206 151S332 27 394 112S484 166 612 57"
          fill="none"
          stroke="#a2e4bf"
          opacity=".46"
        />
      ))}
      <path d="M10 222L155 155L256 174L353 95L443 134L557 68" stroke="#e1faea" fill="none" strokeWidth="2" />
      {[
        [155, 155],
        [256, 174],
        [353, 95],
        [443, 134],
        [557, 68],
      ].map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="5" fill="#0d514c" stroke="#e1faea" strokeWidth="2" />
      ))}
    </svg>
  )
}

export default function Today() {
  const j = useJourney(),
    content = useContent()
  const { isAuthed } = useAuth(),
    { isDone } = useProgress()
  const { profile, plan, positions, last, skills, update } = j
  const [panel, panelSet] = useState('')
  const [busy, working] = useState(false)
  const [selected, pick] = useState(null)
  const [note, say] = useState('')
  const [minutes, setMinutes] = useState(profile.minutes)
  const today = studyDay(profile.zone)
  const candidates = suggest(content, j, isDone, skills)
  const fresh = buildPlan(today, candidates, profile.minutes)
  const active = plan || fresh
  const { steps, deferred } = active
  const completed = steps.filter((s) => s.done)
  const first = steps.find((s) => !s.done)
  const paused = steps.find((s) => s.key === last && !s.done && !positions[last]?.finished)
  const current = steps.find((s) => s.key === selected && !s.done) || paused || first
  const revisiting = steps.find((a) => a.key === selected && a.done)
  const remaining = steps.filter((s) => !s.done).reduce((n, s) => n + s.minutes, 0)
  const lastPosition = positions[last]
  const unlisted =
    lastPosition && !lastPosition.finished && !steps.some((s) => s.key === last) && !deferred.includes(last)
  const alternatives = candidates.filter(
    (a) => !steps.some((s) => s.key === a.key) && !deferred.includes(a.key) && a.minutes <= Number(minutes),
  )
  useEffect(() => {
    if (!plan) update((s) => (s.plan ? s : { ...s, plan: fresh }))
  }, [plan])
  function commit(next) {
    update((s) => ({ ...s, plan: next }))
    pick(null)
    panelSet('')
  }
  async function rebalance(e) {
    e.preventDefault()
    working(true)
    const budget = Number(minutes)
    let suggestion
    if (isAuthed && content.coachEnabled) {
      try {
        suggestion = await api.balance(budget)
      } catch {
        /* use the local schedule */
      }
    }
    const next = buildPlan(
      today,
      suggest(content, j, isDone, skills, suggestion?.action),
      budget,
      completed,
      deferred,
    )
    commit(next)
    say(
      (suggestion?.mode === 'local' ? 'Local coach' : 'Study planner') +
        ' adjusted today’s activities for ' +
        budget +
        ' minutes.',
    )
    working(false)
  }
  const stepInfo = (a) => content.topics.find((t) => t.id === a.topic)
  const position = current && positions[current.key]
  const resume = position && !position.finished
  const setup = profile.status === 'new'
  function skip() {
    if (setup)
      update((s) => (s.profile.status === 'new' ? { ...s, profile: { ...s.profile, status: 'skipped' } } : s))
    panelSet('')
  }
  return (
    <>
      <div className="row page-head">
        <div>
          <p className="dateline">
            {new Intl.DateTimeFormat('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
              timeZone: profile.zone,
            }).format(new Date())}
          </p>
          <h1>Today’s journey</h1>
        </div>
        <button
          className="secondary"
          onClick={() => {
            setMinutes(Math.max(5, remaining || profile.minutes))
            panelSet('adjust')
          }}
        >
          <SlidersHorizontal />
          Edit plan
        </button>
      </div>
      {setup && (
        <div className="welcome">
          <Compass />
          <div>
            <strong>Make this plan yours</strong>
            <p>Choose your goals, topics and study time.</p>
          </div>
          <button className="quiet" onClick={() => panelSet('setup')}>
            Personalize
          </button>
          <button className="icon" onClick={skip} aria-label="Skip setup">
            <X />
          </button>
        </div>
      )}
      {note && (
        <p className="lead" role="status">
          {note}
        </p>
      )}
      {unlisted && (
        <Link className="resume-banner" to={pathTo(lastPosition)}>
          Resume {stepInfo(lastPosition)?.title} ·{' '}
          {lastPosition.id === 'quiz' ? 'Question ' + (1 + (lastPosition.index || 0)) : lastPosition.title}
          <ArrowRight />
        </Link>
      )}
      <section className="day" aria-label="Today's learning plan">
        <div className="hero">
          <Landscape />
          {current ? (
            <div className="feature">
              <span className="meta">
                <span>{stepInfo(current)?.title}</span>
                <span>
                  <Clock3 /> {current.minutes} min
                </span>
              </span>
              <h2>{current.title}</h2>
              <p>{resume ? 'Continue from your last saved position.' : current.reason}</p>
              <Link className="launch" to={pathTo(current, true)}>
                {resume && current.type === 'Quiz'
                  ? 'Resume question ' + ((position.index || 0) + 1)
                  : (resume ? 'Resume ' : 'Start ') + current.type.toLowerCase()}
                <ArrowRight />
              </Link>
            </div>
          ) : (
            <div className="feature">
              <h2>{steps.length ? 'Today’s plan is complete' : 'No activities scheduled'}</h2>
              <p>
                {deferred.length
                  ? 'Postponed work is still available in your courses.'
                  : 'Explore another course or adjust your study time.'}
              </p>
              <Link className="launch" to="/courses">
                Browse courses <ArrowRight />
              </Link>
            </div>
          )}
        </div>
        <div className="itinerary">
          <div className="row">
            <strong>Daily plan</strong>
            <span>
              {completed.length} of {steps.length} complete · About {remaining} min left
            </span>
          </div>
          <div className="stops">
            {steps.map((a, i) => (
              <button
                key={a.key}
                className={a.done ? 'passed' : ''}
                aria-pressed={a.key === current?.key}
                onClick={() => {
                  pick(a.key)
                  if (!a.done) document.querySelector('.launch')?.focus()
                }}
              >
                <span className="stop">{a.done ? <Check aria-label="Completed" /> : i + 1}</span>
                <span>
                  <small>
                    {a.type} · {a.minutes} min
                  </small>
                  <b>{a.title}</b>
                </span>
              </button>
            ))}
          </div>
          {revisiting && <Link to={pathTo(revisiting)}>Revisit {revisiting.title}</Link>}
        </div>
      </section>

      <div className="row section-row">
        <h2>Your courses</h2>
        <Link to="/courses">
          View all <ArrowRight />
        </Link>
      </div>
      <CourseList limit={4} />
      {panel === 'setup' && (
        <Dialog title="Personalize your journey" close={() => panelSet('')}>
          <Preferences close={skip} />
        </Dialog>
      )}
      {panel === 'adjust' && (
        <Dialog title="Edit today’s plan" close={() => panelSet('')}>
          <form className="pref" onSubmit={rebalance}>
            <label>
              Minutes left today
              <input
                type="number"
                min="5"
                max="180"
                required
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
              />
            </label>
            {steps.map((a) => (
              <div className="edit-task" key={a.key}>
                <span>
                  {a.title}
                  <small>{a.done ? 'Complete' : a.minutes + ' min'}</small>
                </span>
                {!a.done && (
                  <>
                    <button className="quiet" type="button" disabled={busy} onClick={() => panelSet(a)}>
                      <ArrowLeftRight />
                      Swap
                    </button>
                    <button
                      className="quiet"
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        commit({
                          ...active,
                          steps: steps.filter((x) => x !== a),
                          deferred: [...deferred, a.key],
                        })
                        say('Postponed for today. Your work is saved.')
                      }}
                    >
                      <CalendarClock />
                      Postpone
                    </button>
                  </>
                )}
              </div>
            ))}
            {deferred.length > 0 && (
              <button
                className="quiet"
                type="button"
                onClick={() => commit(buildPlan(today, candidates, Number(minutes), completed))}
              >
                Include postponed activities
              </button>
            )}
            <button disabled={busy} className="primary">
              {busy ? 'Rebalancing…' : 'Rebalance plan'}
            </button>
          </form>
        </Dialog>
      )}
      {typeof panel === 'object' && (
        <Dialog title="Choose a replacement" close={() => panelSet('adjust')}>
          {alternatives
            .filter((a) => a.minutes <= Number(minutes) - remaining + panel.minutes)
            .map((a) => (
              <button
                className="replacement"
                key={a.key}
                onClick={() => {
                  commit({ ...active, steps: steps.map((s) => (s.key === panel.key ? a : s)) })
                  say('Replaced ' + panel.title + ' with ' + a.title + '.')
                }}
              >
                {a.title}
                <small>
                  {stepInfo(a)?.title} · {a.minutes} min
                </small>
              </button>
            ))}
          {!alternatives.some((a) => a.minutes <= Number(minutes) - remaining + panel.minutes) && (
            <p>No activity fits this time. Increase your available minutes or postpone this task.</p>
          )}
        </Dialog>
      )}
    </>
  )
}
