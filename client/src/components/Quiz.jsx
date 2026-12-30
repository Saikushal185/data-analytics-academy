import { useState } from 'react'
import { useProgress } from './ProgressContext.jsx'
import { useAuth } from './AuthContext.jsx'
import { useContent } from './ContentContext.jsx'
import { CoachQuiz, Choices } from './CoachQuiz.jsx'
import { api } from '../api.js'

function Question({ item }) {
  const { isDone, complete } = useProgress()
  const { isAuthed } = useAuth()
  const [picked, setPicked] = useState(null)
  const answered = picked !== null
  const correct = answered && picked === item.answer

  function choose(i) {
    if (answered) return
    setPicked(i)
    const right = i === item.answer
    if (right) complete(item.id)
    if (isAuthed) api.recordAttempt(item.id, right).catch(() => {})
  }

  return (
    <div className={`card quiz-q ${isDone(item.id) ? 'is-done' : ''}`}>
      <p className="quiz-prompt">
        {item.q} {isDone(item.id) && <span className="tick">Done</span>}
      </p>
      <Choices question={item} picked={picked} answer={answered ? item.answer : null} onPick={choose} />
      {answered && (
        <div className={`feedback ${correct ? 'fb-ok' : 'fb-no'}`}>
          <strong>{correct ? 'Correct!' : 'Not quite.'}</strong> {item.why}
        </div>
      )}
    </div>
  )
}

export default function Quiz({ items, topic }) {
  const { coachEnabled } = useContent()
  const { email } = useAuth()
  if (!items || !items.length) return null
  if (coachEnabled) return <CoachQuiz key={email || 'guest'} items={items} topic={topic} />
  return (
    <div className="quiz">
      {items.map((item) => (
        <Question key={item.id} item={item} />
      ))}
    </div>
  )
}
