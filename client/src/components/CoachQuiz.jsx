import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, getToken } from '../api.js'
import { useAuth } from './AuthContext.jsx'
import { useProgress } from './ProgressContext.jsx'
import './coach.css'

const day = (date) => new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
const levels = ['Foundation', 'Core', 'Challenge']
const names = {
  practice: 'Guided practice',
  generated: 'AI practice',
  recall: 'Recall practice',
  check: 'Mastery check',
}

function shuffled(options) {
  const ids = options.map((_, i) => i)
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
  }
  return ids
}

function useCoachProgress() {
  const { isAuthed } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const version = useRef(0)
  function reload() {
    if (!isAuthed) return
    const id = ++version.current
    setError('')
    api
      .coachProgress()
      .then((d) => {
        if (version.current === id) setData(d)
      })
      .catch(() => setError('Could not retrieve your coaching history.'))
  }
  useEffect(() => {
    reload()
    window.addEventListener('focus', reload)
    return () => {
      version.current++
      window.removeEventListener('focus', reload)
    }
  }, [isAuthed])
  return {
    data,
    reload,
    warning: error && (
      <p role="alert">
        {error}{' '}
        <button className="btn" onClick={reload}>
          Retry
        </button>
      </p>
    ),
  }
}

function Mark() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="m16 8-2.5 5.5L8 16l2.5-5.5Z" strokeLinejoin="round" />
    </svg>
  )
}

export function Choices({ question, picked, answer, onPick, busy }) {
  const [order] = useState(() => shuffled(question.options))
  return (
    <ul className="quiz-options">
      {order.map((id, i) => {
        const state = answer == null ? '' : id === answer ? ' opt-correct' : id === picked ? ' opt-wrong' : ''
        return (
          <li key={id}>
            <button
              type="button"
              className={'quiz-opt coach-choice' + state}
              disabled={busy || picked != null}
              onClick={() => onPick(id)}
            >
              <span aria-hidden="true">{String.fromCharCode(65 + i)}</span>
              {question.options[id]}
              {state && (
                <b aria-label={id === answer ? 'Correct answer' : 'Your answer'}>
                  {id === answer ? '✓' : '×'}
                </b>
              )}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function Activity({ initial, review = false, onSaved, onFinish, progress }) {
  const { isAuthed } = useAuth()
  const { complete, isDone } = useProgress()
  const [question, setQuestion] = useState(initial)
  const [picked, setPicked] = useState(null)
  const [result, setResult] = useState(null)
  const [suggestion, setSuggestion] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [closed, setClosed] = useState(false)
  const [ownerToken] = useState(getToken)
  const attempt = useRef(review ? initial : null)
  const header = useRef(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const base = !review && question.id === initial.id
  const done = !review && isDone(initial.id)
  const lessonId = suggestion?.lessonId || attempt.current?.lessonId
  const level = result?.level ?? progress?.level

  async function answer(option) {
    if (busy) return
    const owner = ownerToken
    if (owner !== getToken()) {
      setError('Your account changed. Reload to continue.')
      return
    }
    setError('')
    setPicked(option)
    setBusy('Checking answer…')
    try {
      const item = attempt.current || (await api.coachStart(initial.id))
      if (!alive.current || owner !== getToken()) return
      attempt.current = item
      if (base && (item.q !== initial.q || JSON.stringify(item.options) !== JSON.stringify(initial.options)))
        throw Error('Question changed. Refresh the course.')
      const outcome = await api.coachAnswer(item.id, option)
      if (!alive.current || owner !== getToken()) return
      setResult(outcome)
      if (base && outcome.correct) complete(initial.id)
      onSaved()
      if (outcome.verified || (review && outcome.correct)) {
        setSuggestion({ action: 'continue', lessonId: item.lessonId })
      } else {
        setBusy('Choosing your next step…')
        const next = await api.coachNext(item.id).catch(() => ({ action: 'lesson', lessonId: item.lessonId }))
        if (alive.current) setSuggestion(next)
      }
    } catch (e) {
      setError(e.message)
    } finally {
      if (alive.current) setBusy('')
    }
  }

  function advance() {
    attempt.current = suggestion
    setQuestion(suggestion)
    setPicked(null)
    setResult(null)
    setSuggestion(null)
    header.current?.focus()
  }

  function finish() {
    setClosed(true)
    if (review) return onFinish()
    const next = header.current?.closest('article')?.nextElementSibling
    if (next) next.querySelector('.quiz-prompt')?.focus()
    else header.current?.focus()
  }

  const follow = suggestion?.id
  const feedback =
    result ||
    (base &&
      picked != null && { correct: picked === initial.answer, answer: initial.answer, why: initial.why })
  const title = result?.verified
    ? 'Mastery verified'
    : result?.mastered
      ? 'Previously verified'
      : 'Practice recorded'
  return (
    <article className={'card quiz-q coach-activity' + (done ? ' is-done' : '')}>
      {!base && (
        <div className="coach-caption">
          <Mark />
          {names[question.kind]} · {question.skill}
          {question.level && <span>{question.level}</span>}
        </div>
      )}
      {base && !result && progress && (
        <div className="coach-history">
          {progress.verifiedAt ? 'Verified' : 'Practiced'} ·{' '}
          {progress.due ? 'Review due' : 'Review ' + day(progress.dueAt)}
        </div>
      )}
      <p ref={header} className="quiz-prompt" tabIndex={-1}>
        {question.q} {base && done && <span className="tick">Done</span>}
      </p>
      <Choices
        key={question.id}
        question={question}
        picked={picked}
        answer={feedback?.answer}
        onPick={answer}
        busy={!!busy}
      />
      <div aria-live="polite">
        {feedback && (
          <div className={'feedback ' + (feedback.correct ? 'fb-ok' : 'fb-no')}>
            <strong>{feedback.correct ? 'Correct. ' : 'Not quite. '}</strong>
            {feedback.why}
          </div>
        )}
        {error && (
          <div role="alert" className="coach-error">
            Answer not saved. {error}{' '}
            <button className="btn" onClick={() => answer(picked)}>
              Retry
            </button>
          </div>
        )}
        {result && (
          <section className="coach-next">
            <div className="coach-caption">
              <Mark /> {isAuthed ? title : 'In-session practice'}
              <span>{levels[level]}</span>
            </div>
            {result.dueAt && (
              <small>
                Next review · {day(result.dueAt)}
                {!result.mastered &&
                  (result.canVerify ? ' · Mastery unverified' : ' · No verified check available')}
              </small>
            )}
            {!closed && (
              <>
                {suggestion?.reason && <p>{suggestion.reason}</p>}
                {follow && !suggestion.reason && (
                  <p>
                    {suggestion.kind === 'check'
                      ? 'Try a fresh example on your own to verify this skill.'
                      : 'Apply the same idea in a different example.'}
                  </p>
                )}
                {suggestion?.action === 'lesson' && (
                  <p>
                    {lessonId && review ? (
                      <Link to={'/topic/' + attempt.current.topic + '#' + lessonId}>Revisit this lesson</Link>
                    ) : (
                      'Revisit the concept before your next attempt.'
                    )}
                  </p>
                )}
                {suggestion?.action === 'explain' && <p>{suggestion.why}</p>}
                {busy && <p className="coach-history">{busy}</p>}
                <div className="coach-actions">
                  {follow && (
                    <button className="btn btn-primary" onClick={advance}>
                      {suggestion.kind === 'check' ? 'Check mastery' : 'Try another'}
                    </button>
                  )}
                  {lessonId && (!result.correct || suggestion?.action === 'lesson') && !review && (
                    <a href={'#' + lessonId} className="btn">
                      Revisit lesson
                    </a>
                  )}
                  <button className="btn" onClick={finish}>
                    {review ? 'Back to reviews' : 'Continue quiz'}
                  </button>
                </div>
              </>
            )}
          </section>
        )}
        {!result && busy && <span className="coach-history">{busy}</span>}
      </div>
    </article>
  )
}

export function CoachQuiz({ items, topic }) {
  const { data, reload, warning } = useCoachProgress()
  const { isAuthed } = useAuth()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const records = data?.skills.filter((s) => items.some((item) => item.id === s.id)) || []
  async function permission(e) {
    setSaving(true)
    setError('')
    try {
      await api.coachPermission(topic.customId, e.target.checked)
      reload()
    } catch {
      setError('Permission could not be saved. Please try again.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="quiz">
      <aside className="coach-panel">
        <div className="coach-caption">
          <Mark />
          Adaptive coach
          {isAuthed && data && (
            <span>
              {records.filter((r) => r.verifiedAt).length} of {items.length} verified
            </span>
          )}
        </div>
        {isAuthed ? (
          <p>
            Practice adapts as you answer. Only independent checks verify a skill.{' '}
            <Link to="/review">View reviews</Link>
          </p>
        ) : (
          <p>
            Get feedback and extra practice as you go. <Link to="/login">Sign in</Link> to verify skills and
            schedule reviews.
          </p>
        )}
        {topic.isCustom && data && (
          <label className="coach-toggle">
            <input
              type="checkbox"
              disabled={saving}
              checked={data.cloudCourses.includes(topic.customId)}
              onChange={permission}
            />
            Allow cloud practice for this course if local AI is unavailable. Share only the concept and
            explanation.
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        {warning}
      </aside>
      {items.map((item) => (
        <Activity
          key={item.id}
          initial={item}
          onSaved={reload}
          progress={records.find((s) => s.id === item.id)}
        />
      ))}
    </div>
  )
}

export function CoachReviews({linkFor}) {
  const { data, reload, warning } = useCoachProgress()
  const [question, setQuestion] = useState(null)
  const [pending, setPending] = useState(null)
  const [error, setError] = useState('')
  async function start(id) {
    setPending(id)
    setError('')
    try {
      setQuestion(await api.coachStart(id, true))
    } catch (e) {
      setError(e.message)
      reload()
    } finally {
      setPending(null)
    }
  }
  if (question)
    return (
      <Activity
        key={question.id}
        initial={question}
        review
        onSaved={reload}
        onFinish={() => {
          setQuestion(null)
          reload()
        }}
      />
    )
  if (!data?.skills.length) return warning
  const due = data.skills.filter((s) => s.due)
  return (
    <aside className="coach-panel">
      <div className="coach-caption">
        <Mark />
        Skill reviews <span>{due.length} due</span>
      </div>
      {warning}
      {error && <p role="alert">{error}</p>}
      {data.skills.slice(0, linkFor?data.skills.length:4).map((s) => (
        <div className="coach-row" key={s.id}>
          <div>
            <strong>{s.label}</strong>
            <small>
              {s.verifiedAt ? 'Verified' : 'Practiced'} · {levels[s.level]}
            </small>
          </div>
          {s.due && linkFor?.(s) ? <Link className="btn btn-primary" to={linkFor(s)}>Review</Link> : s.due ? (
            <button className="btn btn-primary" disabled={!!pending} onClick={() => start(s.id)}>
              {pending === s.id ? 'Preparing…' : 'Review'}
            </button>
          ) : (
            <span>{day(s.dueAt)}</span>
          )}
        </div>
      ))}
      {!linkFor && data.skills.length > 4 && <small>Showing the next four of {data.skills.length} skills.</small>}
    </aside>
  )
}
