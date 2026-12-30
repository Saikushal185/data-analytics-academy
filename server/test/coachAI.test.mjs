import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chooseActivity, generatePractice, validPractice } from '../services/coachAI.js'

const sample = {
  q: 'Which chart connects observations over time?',
  options: ['Line', 'Pie', 'Tree', 'Bubble'],
  answer: 0,
  why: 'A line connects time-ordered points.',
}
const skill = { skill: 'Chart selection', base: { why: 'Custom explanation' }, history: 'private data' }
const missing = async () => {
  throw Error('Timed out')
}
const blocked = async () => false
const allowed = async () => true

test('local coach can select only an approved action', async () => {
  const actions = ['practice', 'lesson']
  const pick = (ask) => chooseActivity({ misses: 2 }, actions, 'practice', ask)
  assert.equal((await pick(async () => ({ action: 'lesson' }))).mode, 'local')
  assert.equal((await pick(async () => ({ action: 'awardXP' }))).action, 'practice')
  assert.equal((await pick(async () => ({ action: 'check' }))).mode, 'rules')
  assert.equal((await pick(missing)).mode, 'rules')
})
test('cloud request contains only teaching material and respects custom consent', async () => {
  process.env.COACH_CLOUD = 'on'
  const calls = []
  const provider = (prompt) =>
    prompt.includes('unambiguous')
      ? { answer: 0, unambiguous: true }
      : { ...sample, kind: 'check', verified: true }
  const cloud = async (prompt) => {
    calls.push(prompt)
    return provider(prompt)
  }
  const custom = { ...skill, customId: 17 }
  const gen = (s, consent, provider = missing) => generatePractice(s, 'Core', [], consent, provider, cloud)
  assert.equal((await gen(skill, blocked)).kind, 'generated')
  assert.ok(!calls[0].includes('Custom explanation'))
  assert.equal(await gen(custom, blocked), null)
  assert.equal(calls.length, 2)
  const item = await gen(custom, allowed)
  assert.equal(item.verified, undefined)
  assert.equal(item.kind, 'generated')
  assert.ok(calls[2].includes('Custom explanation'))
  assert.ok(calls.every((c) => !c.includes('private data')))
  await gen(custom, allowed, provider)
  assert.equal(calls.length, 4)
  process.env.COACH_CLOUD = 'off'
  assert.equal(await gen(custom, allowed), null)
  assert.equal(calls.length, 4)
  assert.equal(
    await gen(custom, blocked, async (prompt) =>
      prompt.includes('unambiguous') ? { answer: 1, unambiguous: true } : sample
    ),
    null
  )
})
test('only the local writer sees the lesson explanation and previous practice prompts', async () => {
  const prompts = []
  const ask = async (prompt) => {
    prompts.push(prompt)
    return prompts.length === 1 ? sample : { answer: 0, unambiguous: true }
  }
  const question = await generatePractice(skill, 'Core', ['Old question'], blocked, ask, null)
  assert.equal(question.kind, 'generated')
  assert.match(prompts[0], /Custom explanation/)
  assert.match(prompts[0], /Old question/)
  assert.doesNotMatch(prompts[1], /Custom explanation|Old question|A line connects/)
  assert.match(prompts[1], /"index":0,"text":"Line"/)
})

test('reject stale prompts, missing keys, duplicates and invalid explanations', () => {
  assert.ok(validPractice(sample, []))
  assert.ok(!validPractice(sample, [sample.q.toUpperCase()]))
  for (const invalid of [
    { answer: -1 },
    { answer: 4 },
    { answer: undefined },
    { options: ['ab', 'Ab', 'd', 'e'] },
    { why: 'This is unrelated' },
    { why: '' },
  ])
    assert.ok(!validPractice({ ...sample, ...invalid }, []))
})
