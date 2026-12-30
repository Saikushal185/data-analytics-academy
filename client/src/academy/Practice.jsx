import SuccessMark from './SuccessMark.jsx'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ArrowRight, Compass } from 'lucide-react'
import { Choices } from '../components/CoachQuiz.jsx'
import { useJourney } from './Journey.jsx'
import { useAuth } from '../components/AuthContext.jsx'
import { useProgress } from '../components/ProgressContext.jsx'
import { useContent } from '../components/ContentContext.jsx'
import { api, getToken } from '../api.js'

export default function Practice({ a, t }) {
  const { positions, save, skills, busy: syncing, problem, refreshSkills } = useJourney()
  const { isAuthed } = useAuth(),
    { complete } = useProgress()
  const { coachEnabled, coachCloudEnabled } = useContent()
  const loc = useLocation()
  const review = a.type === 'Review'
  const p = positions[a.key] || {}
  const list = review ? t.quiz.filter((q) => q.id === a.skill) : t.quiz
  const index = Math.min(p.index || 0, list.length - 1)
  const base = list[index]
  const answers = p.answers || {}
  const saved = answers[base?.id]
  const [question, show] = useState(review ? null : base)
  const [celebrate, setCelebrate] = useState(false)
  const [result, setResult] = useState(!review ? saved : null)
  const [picked, pick] = useState(saved?.picked ?? null)
  const [suggestion, suggest] = useState(null)
  const [error, report] = useState('')
  const [busy, setBusy] = useState(false)
  const [permission, allow] = useState(false)
  const [advising, wait] = useState(false)
  const [canGenerate, setCanGenerate] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [practiceError, setPracticeError] = useState('')
  const [owner] = useState(getToken)
  const attempt = useRef(null),
    live = useRef(true)
  const baseMode = !review && question?.id === base?.id
  const finished = list.every((q) => answers[q.id])
  const summary = p.summary && finished
  const upcoming = skills.find((s) => list.some((q) => q.id === s.id))
  const count = list.filter((q) => answers[q.id]?.correct).length
  useEffect(() => {
    if (coachEnabled)
      api
        .tutorStatus()
        .then((s) => setCanGenerate(s.installed))
        .catch(() => {})
    if (t.isCustom && coachEnabled && coachCloudEnabled)
      api
        .coachProgress()
        .then((d) => allow(d.cloudCourses.includes(t.customId)))
        .catch(() => {})
  }, [t.customId])
  useEffect(() => {
    live.current = true
    let active = true
    async function restore() {
      if (!coachEnabled || summary) return
      if (!review && !p.attempt) return
      if (!isAuthed && p.attempt) return
      setBusy(true)
      try {
        if (p.attempt && p.skill === base.id) {
          const prev = await api.coachResume(p.attempt)
          if (!active) return
          attempt.current = prev.question
          const original = !review && prev.question.kind === 'base'
          show(original ? base : prev.question)
          pick(prev.picked)
          setResult(prev.result)
          if (prev.result) {
            if ((original || review) && !saved) {
              if (original && prev.result.correct && !(await complete(base.id)))
                throw Error('Please retry saving your course credit.')
              record(prev.result, prev.picked, prev.question, original || review)
            }
            advise(prev.question, prev.result)
          }
        } else if (review && !saved) {
          const item = await api.coachStart(base.id, true)
          if (!active) return
          show(item)
          attempt.current = item
          save(a, { skill: base.id, attempt: item.id })
        } else if (review && saved) {
          save(a, { summary: true }, true)
        }
      } catch (e) {
        if (active) report(e.message)
      } finally {
        if (active) setBusy(false)
      }
    }
    restore()
    return () => {
      live.current = false
      active = false
    }
  }, [])
  function record(outcome, choice, item, assigned) {
    const next = { ...answers }
    if (assigned)
      next[base.id] = { picked: choice, correct: outcome.correct, answer: outcome.answer, why: outcome.why }
    save(
      a,
      { index, answers: next, skill: base.id, attempt: isAuthed ? item?.id : null, summary: false },
      list.every((q) => next[q.id]),
    )
  }
  async function advise(item, outcome) {
    if (outcome.verified || (review && outcome.correct)) return
    wait(true)
    try {
      const next = await api.coachNext(item.id)
      if (live.current) suggest(next)
    } catch {
      if (live.current) suggest({ action: 'lesson', lessonId: item.lessonId })
    } finally {
      if (live.current) wait(false)
    }
  }
  async function answer(choice) {
    if (busy || owner !== getToken()) return
    pick(choice)
    setBusy(true)
    report('')
    try {
      let outcome, item
      if (coachEnabled) {
        item = attempt.current || (await api.coachStart(base.id, review))
        if (item.q !== question.q || JSON.stringify(item.options) !== JSON.stringify(question.options))
          throw Error('Question changed. Reload the activity.')
        attempt.current = item
        if (isAuthed && !(await save(a, { attempt: item.id, skill: base.id, index })))
          throw Error('Your position is still saving. Please retry.')
        outcome = await api.coachAnswer(item.id, choice)
      } else {
        outcome = { correct: choice === base.answer, why: base.why, answer: base.answer }
        if (isAuthed) await api.recordAttempt(base.id, outcome.correct)
      }
      if (owner !== getToken()) return
      if (baseMode && outcome.correct && !(await complete(base.id)))
        throw Error('Please retry saving your course credit.')
      record(outcome, choice, item, baseMode || (review && !saved))
      if (!live.current) return
      setCelebrate(outcome.correct)
      setResult(outcome)
      if (coachEnabled) {
        refreshSkills()
        advise(item, outcome)
      }
    } catch (e) {
      if (e.status === 404 && !isAuthed && baseMode) attempt.current = null
      report(e.message)
    } finally {
      setBusy(false)
    }
  }
  async function generate() {
    if (!attempt.current || generating || owner !== getToken()) return
    setGenerating(true)
    setPracticeError('')
    try {
      const exercise = await api.coachPractice(attempt.current.id)
      if (live.current && owner === getToken()) follow(exercise)
    } catch (e) {
      if (live.current) setPracticeError(e.message)
    } finally {
      if (live.current) setGenerating(false)
    }
  }
  function follow(exercise) {
    setPracticeError('')
    show(exercise)
    pick(null)
    setCelebrate(false)
    setResult(null)
    attempt.current = exercise
    save(a, { attempt: isAuthed ? exercise.id : null, skill: base.id })
    suggest(null)
  }
  function advance() {
    if (finished) save(a, { summary: true, attempt: null }, true)
    else save(a, { index: list.findIndex((q) => !answers[q.id]), attempt: null })
    window.scrollTo(0, 0)
  }
  if (review && !coachEnabled)
    return (
      <p>
        Skill reviews are paused. <Link to="/courses">Browse courses</Link>
      </p>
    )
  if (summary && (syncing || problem))
    return (
      <p role="status">
        {problem ? 'Your answers are pending. Retry the save above.' : 'Saving your results…'}
      </p>
    )
  if (summary)
    return (
      <div className="results">
        <h2>Practice complete</h2>
        <p>
          {count} of {list.length} correct
        </p>
        <div className="segments">
          {list.map((q) => (
            <i key={q.id} className={answers[q.id].correct ? 'yes' : ''} />
          ))}
        </div>
        {count < list.length ? (
          <>
            <h3>Revisit these questions</h3>
            {list
              .filter((q) => !answers[q.id].correct)
              .map((q) => (
                <details key={q.id}>
                  <summary>{q.q}</summary>
                  {answers[q.id].why}
                </details>
              ))}
          </>
        ) : (
          <p>All answers correct. Verified skills are tracked separately.</p>
        )}
        {coachEnabled && isAuthed && (
          <p>
            <Link to="/review">
              {upcoming
                ? 'Next review · ' + upcoming.label + ' · ' + new Date(upcoming.dueAt).toLocaleDateString()
                : 'View scheduled skill reviews'}
            </Link>
          </p>
        )}
        {!review && (
          <button
            className="secondary"
            onClick={() => save(a, { answers: {}, index: 0, attempt: null, summary: false }, false)}
          >
            Practice again
          </button>
        )}
      </div>
    )
  if (!question)
    return (
      <p role="status">
        {error || 'Preparing your review…'} {error && <Link to="/review">Back to reviews</Link>}
      </p>
    )
  return (
    <article className="coach-activity">
      <div className="row">
        <span className="eyeline">
          {baseMode
            ? 'Question ' + (index + 1) + ' of ' + list.length
            : question.kind === 'generated'
              ? 'AI practice · ' + question.level
              : question.kind === 'check'
                ? 'Mastery check'
                : review
                  ? 'Skill review'
                  : 'Guided practice'}
        </span>
        {coachEnabled && (
          <span className="coach-tag">
            <Compass />
            Adaptive coach
          </span>
        )}
      </div>
      <h2 className="quiz-prompt">{question.q}</h2>
      <Choices
        key={question.id}
        question={question}
        picked={picked}
        answer={result?.answer}
        busy={busy || syncing || !!problem}
        onPick={answer}
      />
      <div aria-live="polite">
        {error && (
          <p role="alert">
            {error}{' '}
            <button
              className="secondary"
              onClick={() => (picked == null ? location.reload() : answer(picked))}
            >
              Retry
            </button>
            {!baseMode && saved && (
              <button className="quiet" onClick={advance}>
                Continue quiz
              </button>
            )}
          </p>
        )}
        {busy && <p role="status">Checking your answer…</p>}
        {result && (
          <div className="coach-next">
            <span role="status">
              {result.correct && <SuccessMark animate={celebrate} />}
              <strong>{result.correct ? 'Correct. ' : 'Not quite. '}</strong>
              {result.why}
            </span>
            {coachEnabled && (
              <p>
                {!isAuthed
                  ? 'In-session practice'
                  : result.verified
                    ? 'Mastery verified'
                    : result.mastered
                      ? 'Previously verified'
                      : result.canVerify
                        ? 'Practice recorded · Mastery unverified'
                        : 'Practice recorded · No verified check available'}
                {result.dueAt && ' · Review ' + new Date(result.dueAt).toLocaleDateString()}
              </p>
            )}
            {suggestion?.reason && <p>{suggestion.reason}</p>}
            {practiceError && <p role="alert">{practiceError}</p>}
            {generating && <p role="status">Writing and checking a new question locally…</p>}
            {advising && <p>Preparing an optional exercise…</p>}
            <div className="actions">
              {suggestion?.id && (
                <button onClick={() => follow(suggestion)} disabled={generating} className="secondary">
                  {suggestion.kind === 'check'
                    ? 'Check mastery'
                    : suggestion.kind === 'generated'
                      ? 'Try AI practice'
                      : 'Try another'}
                </button>
              )}
              {canGenerate && attempt.current && !advising && suggestion?.kind !== 'generated' && (
                <button
                  className="secondary"
                  onClick={generate}
                  disabled={generating || syncing || !!problem}
                >
                  Generate practice
                </button>
              )}
              {suggestion?.lessonId && !result.correct && (
                <Link to={'/topic/' + t.id + '#' + suggestion.lessonId}>Revisit lesson</Link>
              )}
              <button className="primary" disabled={syncing || !!problem} onClick={advance}>
                {finished ? 'View results' : 'Continue quiz'}
                <ArrowRight />
              </button>
            </div>
          </div>
        )}
      </div>
      {coachEnabled && !isAuthed && (
        <p className="footnote">
          <Link to="/login" state={{ from: loc.pathname + loc.search + loc.hash }}>
            Sign in
          </Link>{' '}
          to verify skills and schedule reviews.
        </p>
      )}
      {coachEnabled && coachCloudEnabled && t.isCustom && (
        <label className="coach-toggle">
          <input
            type="checkbox"
            checked={permission}
            onChange={async (e) => {
              try {
                const r = await api.coachPermission(t.customId, e.target.checked)
                allow(r.allow)
              } catch {
                report('Could not update your choice.')
              }
            }}
          />
          Allow cloud practice for this course when local AI is unavailable. Share only the concept and
          explanation.
        </label>
      )}
    </article>
  )
}
