import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useContent } from './ContentContext.jsx'
import { useToast } from './ToastContext.jsx'

export default function GenerateForm() {
  const content = useContent()
  const { addToast } = useToast()
  const navigate = useNavigate()
  const [topic, setTopic] = useState('')
  const [showForm, setShowForm] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    const t = topic.trim()
    if (!t) return
    try {
      const result = await content.generateCustomTopic(t)
      if (result) {
        setTopic('')
        setShowForm(false)
        addToast({ title: 'Topic generated' })
        navigate(`/topic/${result.id}`)
      }
    } catch (err) {
      addToast({ title: err.message || 'Generation failed. Is Ollama running?' })
    }
  }

  if (!showForm) {
    return (
      <button className="generate-toggle" onClick={() => setShowForm(true)}>
        + Generate
      </button>
    )
  }

  return (
    <form className="generate-form" onSubmit={handleSubmit}>
      <input
        type="text"
        className="generate-input"
        aria-label="Course topic"
        placeholder="e.g. Machine Learning"
        value={topic}
        onChange={(e) => setTopic(e.target.value)}
        disabled={content.generating}
        autoFocus
      />
      <div className="generate-actions">
        <button type="submit" className="generate-btn" disabled={content.generating || !topic.trim()}>
          {content.generating ? 'Generating…' : 'Create'}
        </button>
        <button
          type="button"
          className="generate-cancel"
          onClick={() => setShowForm(false)}
          disabled={content.generating}
        >
          Cancel
        </button>
      </div>
      {content.courseCloudEnabled && <small>If the local model fails, your topic may be sent to a cloud AI provider. Leave out personal or confidential details.</small>}
    </form>
  )
}
