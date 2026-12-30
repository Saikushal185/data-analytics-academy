export function blank() {
  return {
    profile: {
      status: 'new',
      goal: 'Build core skills',
      level: 'Beginner',
      topics: [],
      minutes: 20,
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
    positions: {},
    plan: null,
    last: null,
  }
}

export function studyDay(zone, now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

export function activities(content, t) {
  const items = []
  const add = (type, item, minutes, title = item.title) =>
    items.push({
      type,
      topic: t.id,
      id: item.id,
      key: t.id + '/' + item.id,
      title,
      minutes,
      item,
    })
  t.lessons.forEach((l) => add('Lesson', l, 8))
  if (t.id === 'sql') content.sql.challenges.forEach((c) => add('SQL', c, 8))
  if (t.id === 'python') content.python.exercises.forEach((e) => add('Python', e, 8))
  if (t.quiz?.length)
    add('Quiz', { id: 'quiz' }, Math.max(4, t.quiz.length), t.title.split(' (')[0] + ' quiz')
  t.interview?.forEach((q, i) => add('Interview', q, 4, 'Interview question ' + (i + 1)))
  if (t.capstone) add('Project', t.capstone, 15)
  return items
}

export function asStep({ item, ...a }, reason) {
  return { ...a, done: false, reason }
}
export function pathTo(a, planned = false) {
  return '/topic/' + a.topic + (planned ? '?from=today' : '') + '#' + encodeURIComponent(a.id)
}
export function reviewStep(t, skill) {
  const id = 'review-' + skill.id
  return {
    topic: t.id,
    id,
    key: t.id + '/' + id,
    type: 'Review',
    title: skill.label,
    minutes: 4,
    skill: skill.id,
    dueAt: skill.dueAt,
    done: false,
    reason: 'This skill is due for review.',
  }
}

// Each group contributes one suggestion before taking more from the same group.
export function suggest(content, state, isDone, skills = [], priority) {
  const { profile, positions, last } = state
  const topics = [...content.topics]
  const favorite = profile.topics.length
    ? profile.topics
    : profile.goal === 'Tell stories with data'
      ? ['dataviz', 'business']
      : profile.goal === 'Prepare for interviews'
        ? ['sql', 'stats']
        : profile.goal === 'Work with real datasets'
          ? ['python', 'sql']
          : ['dataviz']
  const rank = (t) => (favorite.includes(t.id) ? favorite.indexOf(t.id) : 100)
  topics.sort((a, b) => rank(a) - rank(b))
  const groups = { review: [], resume: [], learn: [], practice: [], later: [], repeat: [] }
  for (const t of topics) {
    const list = activities(content, t)
    const focus = favorite.includes(t.id)
    const due = skills.filter((s) => s.due && t.quiz?.some((q) => q.id === s.id))
    due.forEach((s) => groups.review.push({ ...reviewStep(t, s), level: s.level }))
    let introduced = false
    for (const a of list) {
      const p = positions[a.key]
      const finished = a.type === 'Quiz' ? p?.finished || t.quiz.every((q) => isDone(q.id)) : isDone(a.id)
      if (finished) {
        if (a.type === 'Quiz') groups.repeat.push(asStep(a, 'Refresh a skill you have practiced.'))
        continue
      }
      if (p && !p.finished) {
        groups.resume.push(asStep(a, 'Continue where you paused.'))
        continue
      }
      if (a.type === 'Lesson') {
        groups[introduced ? 'later' : 'learn'].push(
          asStep(
            a,
            t.id === 'dataviz' && a.id === t.lessons[0]?.id
              ? 'Match each question to a chart that answers it.'
              : 'Continue with ' + t.title + '.',
          ),
        )
        introduced = true
      } else if (a.type === 'Project' && introduced) continue
      else if (
        a.type === 'Quiz' ||
        !introduced ||
        (a.type === 'Interview' && (focus || profile.goal === 'Prepare for interviews'))
      ) {
        groups.practice.push(
          asStep(
            a,
            a.type === 'Interview'
              ? 'Rehearse a clear explanation.'
              : 'Check how well you can apply the concepts.',
          ),
        )
      } else groups.later.push(asStep(a, 'Practice the next skill.'))
    }
  }
  groups.resume.sort((a, b) => Number(b.key === last) - Number(a.key === last))
  groups.review.sort((a, b) => a.level - b.level)
  const order = ['review', 'resume', 'learn', 'practice']
  if (profile.level === 'Advanced' || profile.goal === 'Prepare for interviews')
    order.splice(2, 2, 'practice', 'learn')
  if (order.includes(priority)) order.unshift(...order.splice(order.indexOf(priority), 1))
  const result = []
  while (order.some((k) => groups[k].length)) {
    for (const k of order) if (groups[k].length) result.push(groups[k].shift())
  }
  const ranked = [...result, ...groups.later]
  const early = ranked.filter(
    (a) =>
      a.type === 'Review' || (positions[a.key] && !positions[a.key].finished) || favorite.includes(a.topic),
  )
  return [...early, ...ranked.filter((a) => !early.includes(a)), ...groups.repeat]
}

export function buildPlan(day, candidates, budget, completed = [], deferred = []) {
  const steps = [...completed]
  const blocked = new Set([...completed.map((s) => s.key), ...deferred])
  let left = budget
  for (const a of candidates) {
    if (blocked.has(a.key) || a.minutes > left || steps.length >= 40) continue
    steps.push(a)
    blocked.add(a.key)
    left -= a.minutes
  }
  return { day, steps, deferred, minutes: budget + completed.reduce((sum, a) => sum + a.minutes, 0) }
}
export function removeTopic(state, id) {
  const positions = Object.fromEntries(Object.entries(state.positions).filter(([, a]) => a.topic !== id))
  const plan = state.plan && {
    ...state.plan,
    steps: state.plan.steps.filter((a) => a.topic !== id),
    deferred: state.plan.deferred.filter((k) => !k.startsWith(id + '/')),
  }
  return {
    ...state,
    plan,
    positions,
    last: positions[state.last] ? state.last : null,
    profile: { ...state.profile, topics: state.profile.topics.filter((k) => k !== id) },
  }
}
