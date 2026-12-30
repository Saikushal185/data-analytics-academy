import test from 'node:test'
import assert from 'node:assert/strict'
import { publicContent as content } from '../content/index.js'
import {
  activities,
  blank,
  buildPlan,
  suggest,
  studyDay,
  removeTopic,
} from '../../client/src/data/journey.js'

test('all eight course outlines include the existing activities once', () => {
  for (const t of content.topics) {
    const list = activities(content, t)
    assert.equal(list.filter((a) => a.type === 'Quiz').length, 1)
    assert.equal(list.filter((a) => a.type === 'Lesson').length, t.lessons.length)
    assert.equal(new Set(list.map((a) => a.key)).size, list.length)
    if (t.id === 'sql')
      assert.equal(list.filter((a) => a.type === 'SQL').length, content.sql.challenges.length)
    if (t.id === 'python')
      assert.equal(list.filter((a) => a.type === 'Python').length, content.python.exercises.length)
  }
})
test('study day follows the learner across time zones', () => {
  const d = new Date('2026-06-24T23:50:00Z')
  assert.equal(studyDay('Asia/Kolkata', d), '2026-06-25')
  assert.equal(studyDay('America/New_York', d), '2026-06-24')
})
test('rebalance respects time, missed skills, completed steps and deferrals', () => {
  const state = blank()
  state.profile.topics = ['dataviz']
  const skill = { id: 'q-sql-1', label: 'Joins', due: true, level: 0 }
  const candidates = suggest(content, state, () => false, [skill])
  assert.equal(candidates[0].type, 'Review')
  assert.equal(candidates[1].topic, 'dataviz')
  for (const budget of [5, 10, 20, 45, 180]) {
    const plan = buildPlan('2026-12-17', candidates, budget)
    assert.ok(plan.steps.length > 0)
    assert.ok(plan.steps.reduce((sum, s) => sum + s.minutes, 0) <= budget)
    assert.equal(new Set(plan.steps.map((s) => s.key)).size, plan.steps.length)
  }
  const done = { ...candidates[0], done: true }
  const deferred = candidates[1].key
  const revised = buildPlan('2026-12-17', candidates, 10, [done], [deferred])
  assert.deepEqual(revised.steps[0], done)
  assert.ok(!revised.steps.some((s) => s.key === deferred))
  state.plan = revised
  assert.ok(!removeTopic(state, 'sql').plan.steps.some((s) => s.topic === 'sql'))
})
test('preferences, paused work and limited availability affect suggestions', () => {
  const state = blank()
  state.profile.topics = ['excel']
  const candidates = suggest(content, state, () => false)
  assert.equal(candidates[0].topic, 'excel')
  state.last = 'sql/quiz'
  state.positions[state.last] = { topic: 'sql', id: 'quiz', index: 3 }
  assert.equal(suggest(content, state, () => false)[0].key, state.last)
  assert.equal(buildPlan('2026-12-17', candidates, 2).steps.length, 0)
})
