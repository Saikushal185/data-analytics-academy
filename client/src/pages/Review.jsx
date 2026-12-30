import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { CoachReviews } from '../components/CoachQuiz.jsx'
import { useContent } from '../components/ContentContext.jsx'
import { api } from '../api.js'
import { useAuth } from '../components/AuthContext.jsx'

const GRADES = [
  { q: 2, label: 'Again', cls: 'again' },
  { q: 3, label: 'Hard', cls: 'hard' },
  { q: 4, label: 'Good', cls: 'good' },
  { q: 5, label: 'Easy', cls: 'easy' },
]

export default function Review() {
  const { isAuthed, email } = useAuth()
  const { coachEnabled, topics, journeyEnabled } = useContent()
  const linkFor = skill=>{
    const course=topics.find(t=>t.quiz?.some(q=>q.id===skill.id))
    return course ? '/topic/'+course.id+'#review-'+skill.id : null
  }
  const coaching = coachEnabled && isAuthed && <CoachReviews key={email} linkFor={journeyEnabled?linkFor:null} />
  const [queue, setQueue] = useState([])
  const [counts, setCounts] = useState(null)
  const [i, setI] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [loading, setLoading] = useState(true)
  const [failure,fail]=useState('')
  const [saving,setSaving]=useState(false)
  const [doneCount, setDoneCount] = useState(0)

  const load = useCallback(() => {
    setLoading(true);fail('')
    api.reviewsDue()
      .then((d) => { setQueue(d.cards); setCounts(d.counts); setI(0); setFlipped(false) })
      .catch(e=>fail(e.message))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { if (isAuthed) load() }, [isAuthed, load])

  if (!isAuthed)
    return <div className="review-page"><h1>Review</h1><p className="topic-blurb"><Link to="/login">Sign in</Link> to use spaced-repetition review.</p></div>
  if (loading) return <div className="review-page"><h1>Review</h1><p className="topic-blurb">Loading cards…</p></div>

  const card = queue[i]
  if (!card)
    return (
      <div className="review-page">
        <h1>Review</h1>
        {coaching}
        <div className="card review-empty">
          {failure&&<p role="alert">{failure}</p>}<p>{failure?'Reviews unavailable':doneCount > 0 ? `Nice — ${doneCount} card(s) reviewed.` : 'No cards due right now.'}</p>
          {counts && <p className="topic-blurb">{counts.learned}/{counts.total} cards learned.</p>}
          <button className="btn btn-primary" onClick={() => { setDoneCount(0); load() }}>Reload</button>
        </div>
      </div>
    )

  async function grade(q) {
    if(saving)return
    setSaving(true);fail('')
    try{await api.gradeReview(card.id,q)}catch(e){fail(e.message);return}finally{setSaving(false)}
    setDoneCount((n) => n + 1)
    if (i + 1 < queue.length) { setI(i + 1); setFlipped(false) }
    else setQueue([]) // finished session
  }

  return (
    <div className="review-page">
      <div className="review-head">
        <h1>Review</h1>
        <span className="review-counter">{i + 1} / {queue.length}{card.isNew && <span className="review-new">new</span>}</span>
      </div>

      {coaching}
      <h2 className="section-title">Flashcards</h2>
      {failure&&<p role="alert">{failure} Try again.</p>}<div role="button" tabIndex={0} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();setFlipped(true)}}} className="card review-card" onClick={() => setFlipped(true)}>
        <span className="track-label">{card.topicLabel}</span>
        <div className="review-front">{card.front}</div>
        {flipped ? (
          <div className="review-back">{card.back}</div>
        ) : (
          <div className="review-tap">Tap to reveal answer</div>
        )}
      </div>

      {flipped && (
        <div className="review-grades">
          {GRADES.map((g) => (
            <button key={g.q} disabled={saving} className={`btn grade-${g.cls}`} onClick={() => grade(g.q)}>{g.label}</button>
          ))}
        </div>
      )}
    </div>
  )
}
