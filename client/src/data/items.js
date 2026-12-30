import { activities } from './journey.js'
// Trackable items per topic = lessons + quiz questions + interview questions +
// capstone + (sql challenges / python exercises where applicable).

export function itemsForTopic(content, topicId) {
  const topic = content.topics.find((t) => t.id === topicId)
  if (!topic) return []
  return activities(content, topic).flatMap((step) =>
    step.type === 'Quiz' ? topic.quiz.map((q) => q.id) : [step.id]
  )
}

export function topicProgress(content, topicId, isDone) {
  const ids = itemsForTopic(content, topicId)
  const done = ids.filter(isDone).length
  return { done, total: ids.length, pct: ids.length ? Math.round((100 * done) / ids.length) : 0 }
}

export function overallProgress(content, isDone) {
  let done = 0
  let total = 0
  for (const t of content.topics) {
    const p = topicProgress(content, t.id, isDone)
    done += p.done
    total += p.total
  }
  return { done, total, pct: total ? Math.round((100 * done) / total) : 0 }
}
