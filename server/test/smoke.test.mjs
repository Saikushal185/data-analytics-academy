import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
const __dirname = dirname(fileURLToPath(import.meta.url))
const url = new URL(process.env.TEST_DATABASE_URL || 'file:///missing')
if (
  !/^postgres(ql)?:$/.test(url.protocol) ||
  !/^\/[a-z0-9_]+_test$/.test(url.pathname) ||
  !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
  url.search ||
  url.href === process.env.DATABASE_URL
)
  throw new Error(
    'Set TEST_DATABASE_URL to a dedicated local PostgreSQL database ending in _test, separate from DATABASE_URL.',
  )
const admin = new pg.Client({ connectionString: url.href })
const schema = 'test_' + randomUUID().replaceAll('-', '')
url.searchParams.set('options', '-c search_path=' + schema + ' -c timezone=UTC')
process.env.DATABASE_URL = url.href
process.env.NODE_ENV = 'test'
process.env.COACH_ENABLED = 'true'
process.env.JOURNEY_ENABLED = 'true'
process.env.COACH_CLOUD = 'off'
delete process.env.COACH_OLLAMA_URL
process.env.OLLAMA_URL = 'http://127.0.0.1:1'
const PORT = Number(process.env.COACH_TEST_PORT || 3999)
const BASE = `http://127.0.0.1:${PORT}`
let proc
let pool

async function api(path, { method = 'GET', token, body } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  })
  return { status: res.status, json: await res.json().catch(() => ({})) }
}

before(async () => {
  await admin.connect()
  await admin.query('CREATE SCHEMA ' + schema)
  ;({ pool } = await import('../db.js'))
  await start()
})
async function start() {
  proc = spawn('node', ['server/index.js'], {
    cwd: join(__dirname, '..', '..'),
    env: { ...process.env, BIND_HOST: '127.0.0.1', PORT: String(PORT), JWT_SECRET: 'test-secret' },
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  await once(proc, 'spawn')
  // Allow a cold start on laptops while a local model is loading.
  const deadline = Date.now() + 20000
  while (Date.now() < deadline) {
    if (proc.exitCode !== null) throw new Error('Test process exited')
    try {
      const r = await fetch(`${BASE}/api/health`)
      if (r.ok) return
    } catch {}
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('server did not start')
}
async function stop() {
  if (!proc || proc.exitCode !== null || proc.signalCode) return
  const exited = once(proc, 'exit')
  proc.kill()
  await exited
}
after(async () => {
  await stop()
  await pool?.end()
  await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE')
  await admin.end()
})

test('content payload has 8 topics', async () => {
  const { json } = await api('/api/content')
  assert.equal(json.topics.length, 8)
  assert.equal(json.sql.challenges.length, 16)
})

test('register → complete item awards XP and a badge', async () => {
  const reg = await api('/api/auth/register', {
    method: 'POST',
    body: { email: 'a@b.com', password: 'secret1' },
  })
  assert.ok(reg.json.token)
  const token = reg.json.token
  const put = await api('/api/progress/sql-joins', { method: 'PUT', token, body: {} })
  assert.equal(put.json.xpAwarded, 10)
  assert.ok(put.json.newBadges.some((b) => b.id === 'first-step'))
  const stats = await api('/api/me/stats', { token })
  assert.equal(stats.json.xp, 10)
  assert.equal(stats.json.streak, 1)
})

test('SQL grade: correct passes, wrong returns hints, writes rejected', async () => {
  const ok = await api('/api/sql/grade', {
    method: 'POST',
    body: { challengeId: 'sc-1', sql: "SELECT name, region FROM customers WHERE region='West'" },
  })
  assert.equal(ok.json.correct, true)
  const wrong = await api('/api/sql/grade', {
    method: 'POST',
    body: { challengeId: 'sc-1', sql: 'SELECT name, region FROM customers' },
  })
  assert.equal(wrong.json.correct, false)
  assert.ok(wrong.json.hints.length > 0)
  const bad = await api('/api/sql/run', { method: 'POST', body: { sql: 'DROP TABLE customers' } })
  assert.equal(bad.status, 400)
})

test('reviews: due cards exist and grading schedules them out', async () => {
  const reg = await api('/api/auth/register', {
    method: 'POST',
    body: { email: 'c@d.com', password: 'secret1' },
  })
  const token = reg.json.token
  const due = await api('/api/reviews/due', { token })
  assert.ok(due.json.cards.length > 0)
  const card = due.json.cards[0]
  const graded = await api('/api/reviews/grade', {
    method: 'POST',
    token,
    body: { cardId: card.id, quality: 4 },
  })
  assert.equal(graded.json.ok, true)
  assert.ok(graded.json.nextDays >= 1)
})

test('account: change password works and updates login', async () => {
  const reg = await api('/api/auth/register', {
    method: 'POST',
    body: { email: 'e@f.com', password: 'secret1' },
  })
  const token = reg.json.token
  const ch = await api('/api/account/change-password', {
    method: 'POST',
    token,
    body: { currentPassword: 'secret1', newPassword: 'newpass1' },
  })
  assert.equal(ch.json.ok, true)
  const login = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'e@f.com', password: 'newpass1' },
  })
  assert.ok(login.json.token)
})

test('custom tracks: generated lesson-shaped content lists and deletes per user', async () => {
  const reg = await api('/api/auth/register', {
    method: 'POST',
    body: { email: 'tracks@test.com', password: 'secret1' },
  })
  const token = reg.json.token

  const { default: db } = await import('../db.js')
  const { saveTrackForUser } = await import('../services/trackGeneratorService.js')
  const user = await db.prepare('SELECT id FROM users WHERE email = ?').get('tracks@test.com')

  const trackId = await saveTrackForUser(user.id, {
    tag: 'ML',
    title: 'Machine Learning Basics',
    description: 'Learn the core ideas behind practical machine learning.',
    difficulty: 'beginner',
    modules: [
      {
        title: 'Foundations',
        order_index: 1,
        subtopics: ['Features', 'Labels'],
        lessons: [
          {
            title: 'Features and Labels',
            order_index: 1,
            content:
              '<p>A <strong>feature</strong> is an input column and a <strong>label</strong> is the target you predict.</p>',
            code_example: 'X = df[["age"]]\ny = df["spent"]',
            note: 'Keep training-only information out of features.',
            has_code: 1,
          },
        ],
        quiz_questions: [
          {
            question: 'Which value is the label?',
            options: ['Input age', 'Target spend', 'Row id', 'File name'],
            correct_index: 1,
            explanation: 'The label is the target the model learns to predict.',
          },
        ],
        srs_cards: [{ front: 'What is a label?', back: 'The target value being predicted.' }],
      },
    ],
  })

  const mine = await api('/api/tracks/my', { token })
  const track = mine.json.find((t) => t.customId === trackId)
  assert.equal(track.id, `custom-${trackId}`)
  assert.equal(track.title, 'Machine Learning Basics')
  assert.equal(track.lessons[0].title, 'Features and Labels')
  assert.equal(track.quiz[0].answer, 1)

  const itemId = track.quiz[0].id
  const other = await account()
  const setPermission = (t, allow) =>
    api('/api/coach/permission', { method: 'PUT', token: t, body: { trackId, allow } })
  assert.equal((await setPermission(other, true)).status, 404)
  assert.equal((await coach('start', { itemId }, other)).status, 404)
  assert.equal((await setPermission(token, true)).json.allow, true)
  assert.equal((await setPermission(token, false)).json.allow, false)
  const { json: question } = await coach('start', { itemId }, token)
  const answer = await coach('answer', { id: question.id, option: 0 }, token)
  assert.equal(answer.json.mastered, false)
  const suggestion = (await coach('next', { id: question.id }, token)).json
  assert.equal(suggestion.action, 'lesson')
  assert.equal(suggestion.lessonId, track.lessons[0].id)
  const del = await api(`/api/tracks/${trackId}`, { method: 'DELETE', token })
  assert.equal(del.json.ok, true)
  const afterDelete = await api('/api/tracks/my', { token })
  assert.equal((await api('/api/coach/progress', { token })).json.skills.length, 0)
  assert.equal((await pool.query('SELECT id FROM coach_attempts WHERE id=$1', [question.id])).rowCount, 0)
  assert.equal(
    afterDelete.json.some((t) => t.customId === trackId),
    false,
  )
})

const coach = (path, body, token) => api('/api/coach/' + path, { method: 'POST', body, token })
async function account() {
  const reg = await api('/api/auth/register', {
    method: 'POST',
    body: { email: randomUUID() + '@test.invalid', password: 'test-pass' },
  })
  assert.equal(reg.status, 200)
  return reg.json.token
}

test('all 45 questions have a lesson and different practice across eight courses', async () => {
  const { catalog } = await import('../services/coachCatalog.js')
  const { topics } = (await api('/api/content')).json
  assert.equal(catalog.size, 45)
  assert.equal([...catalog.values()].filter((s) => s.variants.length > 0).length, 22)
  for (const topic of topics) {
    for (const item of topic.quiz) {
      const skill = catalog.get(item.id)
      assert.ok(
        topic.lessons.some((l) => l.id === skill.lessonId),
        item.id,
      )
      assert.notEqual(skill.practice.q, item.q)
      assert.equal(new Set(skill.practice.options).size, 3)
      for (const check of skill.variants) assert.equal(JSON.stringify(topics).includes(check.q), false)
    }
    const item = topic.quiz[0]
    const { json: task } = await coach('start', { itemId: item.id })
    assert.equal(task.kind, 'base')
    const { json: result } = await coach('answer', { id: task.id, option: (item.answer + 1) % 4 })
    assert.equal(result.correct, false)
    const { json: follow } = await coach('next', { id: task.id })
    assert.equal(follow.kind, 'practice')
    assert.equal(follow.answer, undefined)
    const { json: treated } = await coach('answer', { id: follow.id, option: 0 })
    assert.equal(treated.verified, false)
    assert.equal(treated.dueAt, undefined)
  }
  assert.equal((await api('/api/coach/progress')).status, 401)
})

test('assessment keys match independent calculations and chart definitions', async () => {
  const { catalog } = await import('../services/coachCatalog.js')
  const { default: Database } = await import('better-sqlite3')
  const db = new Database(':memory:')
  const total = (deliveries) =>
    '$' +
    db
      .prepare(
        'WITH sales(id,amt) AS (VALUES(1,12),(2,15)), deliveries(id) AS (VALUES ' +
          deliveries +
          ') SELECT SUM(amt) AS n FROM sales JOIN deliveries USING(id)',
      )
      .get().n
  const keys = {
    'q-sql-1': [
      total('(1),(1),(2),(2),(2)'),
      '$' +
        db
          .prepare(
            'WITH sales(id,amt) AS (VALUES(1,10),(2,20)), deliveries(id) AS (VALUES(2),(2),(2)) SELECT SUM(amt) AS n FROM sales LEFT JOIN deliveries USING(id)',
          )
          .get().n,
    ],
    'q-sql-2': [
      String(
        db
          .prepare(
            'WITH s(x) AS (VALUES(100),(100),(80),(75)) SELECT dense_rank() OVER (ORDER BY x DESC) AS n FROM s ORDER BY x LIMIT 1',
          )
          .get().n,
      ),
    ],
    'q-sql-3': [
      db
        .prepare(
          "WITH a(d) AS (VALUES(1),(3)) SELECT 'March '||d AS day FROM (SELECT d,row_number() OVER(ORDER BY d DESC) rn FROM a) WHERE rn=1",
        )
        .get().day,
    ],
    'q-sql-4': ["ts >= '2025-04-01'"].filter((predicate) => {
      db.exec('CREATE TABLE events(ts TEXT); CREATE INDEX by_ts ON events(ts)')
      return db
        .prepare('EXPLAIN QUERY PLAN SELECT ts FROM events WHERE ' + predicate)
        .get()
        .detail.includes('SEARCH')
    }),
    'q-sql-5': [
      db.prepare('SELECT 7 NOT IN (2,NULL) AS result').get().result === null ? 'Unknown' : 'Unexpected',
    ],
    'q-sql-6': [
      String(
        db
          .prepare(
            'WITH payments(team,value) AS (VALUES(1,12),(1,18)) SELECT team FROM payments GROUP BY team HAVING SUM(value)>25',
          )
          .all().length,
      ),
    ],
    'q-sql-7': [String(db.prepare('SELECT 1 UNION ALL SELECT 1 UNION SELECT 1 UNION SELECT 2').all().length)],
    'q-stats-4': ['−$' + (800 - 100000 * 0.005)],
    'q-stats-5': [String(12000 * 0.5 - 5400)],
    'q-stats-7': [String(6 * Math.sqrt(100 / 900))],
    'q-py-1': [String((5 + 9) / 2)],
    'q-py-3': [String(8 + 9)],
    'q-py-4': ['[' + [2, 7].map((n, i) => n + [4, 3][i]).join(', ') + ']'],
    'q-model-4': [String([10, 15, 12].at(-1))],
    'q-viz-3': [String((100 - 90) / (95 - 90))],
    'q-stats-6': [String(80 * 0.05)],
    'q-py-2': [String(3 * 4)],
    'q-model-2': [String(new Set(['S1', 'S2', 'S3', 'S4']).size)],
    'q-biz-4': ['−$' + (500 * (20 - 18)).toLocaleString('en-US')],
    'q-xl-1': [['Red', 'Blue'][[4, 7].indexOf(7)]],
    'q-git-3': ['Extract, load, transform'],
    'q-viz-1': ['Line chart', 'Two lines'],
  }
  db.close()
  for (const [id, s] of catalog)
    assert.deepEqual(
      s.variants.map((q) => q.options[q.answer]),
      keys[id] || [],
      id,
    )
})

test('miss, guided practice, independent check, restart and concurrent review', async () => {
  const token = await account()
  const other = await account()
  const itemId = 'q-viz-1'
  const { json: base } = await coach('start', { itemId }, token)
  assert.ok(base.id)
  assert.equal((await coach('answer', { id: base.id, option: 0 }, other)).status, 404)
  assert.equal((await coach('answer', { id: base.id, option: 9 }, token)).status, 400)
  const miss = await coach('answer', { id: base.id, option: 0, correct: true }, token)
  assert.equal(miss.json.correct, false)
  assert.deepEqual(await coach('answer', { id: base.id, option: 1 }, token), miss)
  const { json: practice } = await coach('next', { id: base.id }, token)
  assert.equal(practice.kind, 'practice')
  const { json: result } = await coach('answer', { id: practice.id, option: 0 }, token)
  assert.equal(result.mastered, false)
  const { json: check } = await coach('next', { id: practice.id }, token)
  assert.equal(check.kind, 'check')
  assert.equal(check.answer, undefined)
  assert.equal((await coach('answer', { id: check.id, option: 1 }, token)).json.verified, true)
  const stats = (await api('/api/me/stats', { token })).json
  assert.equal(stats.xp, 0)
  assert.equal(stats.quizAccuracy[0].total, 1)
  await stop()
  await start()
  const progress = (await api('/api/coach/progress', { token })).json
  assert.ok(progress.skills[0].verifiedAt)
  assert.equal(progress.skills[0].due, false)
  assert.equal((await coach('start', { itemId, review: true }, token)).status, 409)
  await pool.query("UPDATE coach_skills SET due_at=now()-interval '1 minute' WHERE skill_id=$1", [itemId])
  const [a, b] = await Promise.all([1, 2].map(() => coach('start', { itemId, review: true }, token)))
  assert.equal(a.json.id, b.json.id)
  assert.equal(a.json.kind, 'check')
  assert.notEqual(a.json.q, check.q)
  const [x, y] = await Promise.all([1, 2].map(() => coach('answer', { id: a.json.id, option: 0 }, token)))
  assert.deepEqual(x, y)
  assert.equal(x.json.correct, true)
  assert.ok(Date.parse(x.json.dueAt) > Date.now() + 5 * 86400000)
  assert.equal(
    (await pool.query('SELECT interval_days FROM coach_skills WHERE skill_id=$1', [itemId])).rows[0]
      .interval_days,
    6,
  )
  assert.equal((await api('/api/coach/progress', { token: other })).json.skills.length, 0)
})

test('stale key is rejected, practice cannot invent mastery, account deletion clears records', async () => {
  const token = await account()
  const { json: stale } = await coach('start', { itemId: 'q-xl-3' }, token)
  await pool.query("UPDATE coach_attempts SET question=jsonb_set(question,'{answer}','99') WHERE id=$1", [
    stale.id,
  ])
  assert.equal((await coach('answer', { id: stale.id, option: 1 }, token)).status, 409)
  const { json: q } = await coach('start', { itemId: 'q-xl-3' }, token)
  const answer = await coach('answer', { id: q.id, option: 1 }, token)
  assert.equal(answer.json.correct, true)
  assert.equal(answer.json.mastered, false)
  const { json: extra } = await coach('next', { id: q.id }, token)
  assert.equal(extra.kind, 'practice')
  assert.equal((await coach('answer', { id: extra.id, option: 0 }, token)).json.mastered, false)
  assert.equal((await coach('next', { id: extra.id }, token)).json.action, 'lesson')
  await api('/api/account', { method: 'DELETE', token })
  assert.equal((await pool.query('SELECT id FROM coach_attempts WHERE id=$1', [q.id])).rowCount, 0)
})

test('legacy custom quiz is practice only, empty course stays empty', async () => {
  const token = await account()
  const uid = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).id
  const legacy = [
    {
      question: 'Choose the fruit',
      options: ['pear', 'chair', 'bus', 'spoon'],
      correct_index: 0,
      explanation: 'A pear grows on a tree.',
    },
  ]
  const {
    rows: [{ id }],
  } = await pool.query(
    "INSERT INTO custom_tracks(user_id,tag,title,description,difficulty,quiz_questions) VALUES ($1,'FR','Fruit','Fruit','beginner',$2) RETURNING id",
    [uid, JSON.stringify(legacy)],
  )
  const itemId = 'custom-' + id + '-quiz-legacy-0'
  const { json: task } = await coach('start', { itemId }, token)
  assert.equal(task.q, legacy[0].question)
  const { json: answer } = await coach('answer', { id: task.id, option: 0 }, token)
  assert.equal(answer.correct, true)
  assert.equal(answer.mastered, false)
  assert.equal((await coach('next', { id: task.id }, token)).json.action, 'explain')
  await pool.query("UPDATE custom_tracks SET quiz_questions='[]' WHERE id=$1", [id])
  assert.equal((await coach('start', { itemId }, token)).status, 404)
})

test('one local decision via the Ollama HTTP contract, followed by a denied action', async () => {
  const { createServer } = await import('node:http')
  const actions = ['lesson', 'awardXP']
  const model = createServer(async (req, res) => {
    let data = ''
    for await (const part of req) data += part
    assert.equal(req.url, '/api/generate')
    assert.equal(JSON.parse(data).format, 'json')
    res.end(JSON.stringify({ response: JSON.stringify({ action: actions.shift() }) }))
  })
  model.listen(0, '127.0.0.1')
  await once(model, 'listening')
  const original = process.env.OLLAMA_URL
  try {
    await stop()
    process.env.OLLAMA_URL = 'http://127.0.0.1:' + model.address().port
    await start()
    for (const action of ['lesson', 'practice']) {
      const { json: task } = await coach('start', { itemId: 'q-viz-1' })
      await coach('answer', { id: task.id, option: 0 })
      const { json: next } = await coach('next', { id: task.id })
      assert.equal(next.action || next.kind, action)
      assert.equal(next.mode, action === 'lesson' ? 'local' : 'rules')
    }
    assert.equal(actions.length, 0)
  } finally {
    model.close()
    process.env.OLLAMA_URL = original
    await stop()
    await start()
  }
})

test('local model streams a full answer, generates a course and offers checked practice without mastery', async () => {
  const { createServer } = await import('node:http')
  const calls = []
  let auditAnswer = 1
  const model = createServer(async (req, res) => {
    let body = ''
    for await (const part of req) body += part
    const input = JSON.parse(body)
    calls.push(input)
    if (req.url === '/api/chat') {
      res.write(JSON.stringify({ message: { content: 'Count ' } }) + '\n')
      // The former 3s deadline interrupted responses even after streaming began.
      await new Promise((resolve) => setTimeout(resolve, 3100))
      res.end(JSON.stringify({ message: { content: 'rows.' }, done: true }) + '\n')
      return
    }
    const question = {
      q: 'Which chart shows how monthly signups change across two years?',
      options: ['Pie', 'Line', 'Gauge', 'Treemap'],
      answer: 1,
      why: 'Line charts show a series over time.',
    }
    const course = {
      title: 'Trends',
      modules: [
        {
          title: 'Monthly data',
          lessons: [{ title: 'Time series', content: '<p>Track <strong>change</strong> over time.</p>' }],
          quiz_questions: [
            {
              question: question.q,
              options: question.options,
              correct_index: question.answer,
              explanation: question.why,
            },
          ],
        },
      ],
    }
    const result =
      input.format === 'json'
        ? course
        : input.format.properties.unambiguous
          ? { answer: auditAnswer, unambiguous: true }
          : question
    res.end(JSON.stringify({ response: JSON.stringify(result) }))
  })
  model.listen(0, '127.0.0.1')
  await once(model, 'listening')
  const original = process.env.OLLAMA_URL
  try {
    await stop()
    process.env.OLLAMA_URL = 'http://127.0.0.1:' + model.address().port
    await start()
    const token = await account()
    const { json: base } = await coach('start', { itemId: 'q-viz-1' }, token)
    assert.equal((await coach('practice', { id: base.id }, token)).status, 409)
    await coach('answer', { id: base.id, option: 0 }, token)
    assert.equal((await coach('practice', { id: base.id }, await account())).status, 404)
    const exercise = (await coach('practice', { id: base.id }, token)).json
    assert.equal(exercise.kind, 'generated')
    assert.equal(exercise.mode, 'local')
    assert.equal(exercise.answer, undefined)
    const outcome = (await coach('answer', { id: exercise.id, option: 1 }, token)).json
    assert.equal(outcome.correct, true)
    assert.equal(outcome.verified, false)
    assert.equal((await coach('practice', { id: exercise.id }, token)).status, 503)
    const { json: guest } = await coach('start', { itemId: 'q-viz-1' })
    await coach('answer', { id: guest.id, option: 0 })
    auditAnswer = 0
    assert.equal((await coach('practice', { id: guest.id })).status, 503)
    assert.equal(calls.length, 5)
    const course = await api('/api/tracks/generate', { method: 'POST', token, body: { topic: 'Trends' } })
    assert.equal(course.status, 200)
    assert.equal(course.json.quiz.length, 1)
    assert.deepEqual(course.json.lessons[0].blocks, [{ p: 'Track change over time.' }])
    const chat = await fetch(BASE + '/api/tutor/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: [{ role: 'user', content: 'Explain COUNT.' }] }),
    })
    assert.equal(await chat.text(), 'Count rows.')
  } finally {
    model.close()
    process.env.OLLAMA_URL = original
    await stop()
    await start()
  }
})

test('private journey saves reject stale edits, duplicate steps and foreign attempts', async () => {
  const token = await account(),
    other = await account()
  const { blank } = await import('../../client/src/data/journey.js')
  const state = blank()
  const save = (revision, state) => api('/api/journey', { token, method: 'PUT', body: { revision, state } })
  const load = (token) => api('/api/journey', { token })
  assert.equal((await api('/api/journey')).status, 401)
  const otherQuestion = await coach('start', { itemId: 'q-viz-1' }, other)
  state.positions['dataviz/quiz'] = {
    id: 'quiz',
    topic: 'dataviz',
    index: 3,
    attempt: otherQuestion.json.id,
    skill: 'q-viz-1',
  }
  assert.equal((await save(0, state)).status, 400)
  assert.equal((await api('/api/coach/attempt/' + otherQuestion.json.id, { token })).status, 404)
  delete state.positions['dataviz/quiz'].attempt
  state.last = 'dataviz/quiz'
  assert.equal((await save(0, state)).json.revision, 1)
  assert.equal((await load(other)).json.revision, 0)
  const races = await Promise.all([save(1, state), save(1, state)])
  assert.deepEqual(races.map((r) => r.status).sort(), [200, 409])
  assert.equal(races.find((r) => r.status === 409).json.state.positions[state.last].index, 3)
  state.positions[state.last].index = -1
  assert.equal((await save(2, state)).status, 400)
  state.positions[state.last].index = 3
  const step = {
    title: 'Quiz',
    type: 'Quiz',
    key: 'dataviz/quiz',
    topic: 'dataviz',
    minutes: 5,
    id: 'quiz',
    done: true,
  }
  state.plan = { day: '2026-12-27', deferred: [], steps: [step, step] }
  assert.equal((await save(2, state)).status, 400)
  await stop()
  await start()
  assert.equal((await load(token)).json.state.last, state.last)
  const uid = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).id
  assert.equal((await api('/api/account', { token, method: 'DELETE' })).status, 200)
  assert.equal((await pool.query('SELECT 1 FROM learning_journeys WHERE user_id=$1', [uid])).rowCount, 0)
})

test(
  'resume across devices, finish a set and preserve daily credit',
  { skip: process.env.TEST_BROWSER !== 'true' },
  async () => {
    const { chromium } = await import('playwright-core')
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
    try {
      const token = await account()
      const email = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).email
      const open = async (width) => {
        const p = await browser.newPage({ viewport: { width, height: 844 }, baseURL: BASE })
        p.setDefaultTimeout(6000)
        await p.goto('/login')
        await p.locator('input[type=email]').fill(email)
        await p.locator('input[type=password]').fill('test-pass')
        await p.locator('button[type=submit]').click()
        await p.waitForSelector('.launch')
        return p
      }
      const phone = await open(390)
      await phone.locator('.stops button').filter({ hasText: 'Data Visualization quiz' }).click()
      await phone.locator('.launch').click()
      for (let i = 1; i <= 3; i++) {
        await phone.getByText('Question ' + i + ' of 5').waitFor()
        await phone.locator('.quiz-opt').first().click()
        await phone.getByText('Continue quiz').click()
      }
      await phone.getByText('Question 4 of 5').waitFor()
      await phone.waitForFunction(() => document.querySelector('.save-state').textContent === 'Saved')
      const laptop = await open(1366)
      await laptop.getByText('Resume question 4').click()
      for (let i = 4; i <= 5; i++) {
        await laptop.getByText('Question ' + i + ' of 5').waitFor()
        await laptop.locator('.quiz-opt').first().click()
        await laptop.getByText(i === 4 ? 'Continue quiz' : 'View results').click()
      }
      await laptop.getByText('Practice complete').waitFor()
      await laptop.getByText('Today’s plan', { exact: true }).click()
      await laptop.getByText(/1 of 3 complete/).waitFor()
      await laptop.getByText('Edit plan').click()
      await laptop.getByLabel('Minutes left today').fill('10')
      await laptop.getByText('Rebalance plan').click()
      await laptop.getByText(/adjusted today/).waitFor()
      await laptop.waitForFunction(() => document.querySelector('.save-state').textContent === 'Saved')
      const saved = (await api('/api/journey', { token })).json.state
      assert.equal(saved.plan.steps.filter((a) => a.done).length, 1)
      assert.ok(saved.plan.steps.filter((a) => !a.done).reduce((n, a) => n + a.minutes, 0) <= 10)
      assert.equal(Object.keys(saved.positions['dataviz/quiz'].answers).length, 5)
      assert.equal(
        (await api('/api/coach/progress', { token })).json.skills.filter((s) => s.verifiedAt).length,
        0,
      )
      const uid = JSON.parse(Buffer.from(token.split('.')[1], 'base64url')).id
      await pool.query(
        "UPDATE coach_skills SET due_at=now()-interval '1 hour' WHERE user_id=$1 AND skill_id='q-viz-1'",
        [uid],
      )
      await phone.goto('/review')
      await phone.locator('.coach-row a').first().click()
      await phone.locator('.quiz-opt').first().click()
      await phone.getByText('View results').click()
      await phone.getByText('Practice complete').waitFor()
      await phone.getByText(/Next review/).waitFor()
      await phone.reload()
      await phone.getByText('Practice complete').waitFor()
    } finally {
      await browser.close()
    }
  },
)

test(
  'sidebar covers the viewport while courses scroll',
  { skip: process.env.TEST_BROWSER !== 'true' },
  async () => {
    const { chromium } = await import('playwright-core')
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
    try {
      const page = await browser.newPage({ baseURL: BASE, viewport: { width: 1366, height: 720 } })
      await page.goto('/courses')
      await page.locator('.course-line').first().waitFor()
      await page.evaluate(() => window.scrollTo(0, 72))
      assert.equal(await page.evaluate(() => window.scrollY), 72)
      const nav = page.locator('.sidenav')
      for (const [width, height] of [
        [1366, 720],
        [390, 660],
      ]) {
        await page.setViewportSize({ width, height })
        if (width === 390) await page.getByRole('button', { name: 'Open menu' }).click()
        const box = await nav.boundingBox()
        assert.ok(Math.abs(box.y) < 1 && Math.abs(box.y + box.height - height) < 1)
      }
    } finally {
      await browser.close()
    }
  },
)

test(
  'sidebar toggle, small-screen drawer and course outline stay independent',
  { skip: process.env.TEST_BROWSER !== 'true' },
  async () => {
    const { chromium } = await import('playwright-core')
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
    try {
      const page = await browser.newPage({ baseURL: BASE, viewport: { width: 1366, height: 720 } })
      page.setDefaultTimeout(10000)
      const button = (name) => page.getByRole('button', { name, exact: true })
      const nav = page.locator('.sidenav')
      await page.goto('/reference')
      await page.locator('.reference-page').waitFor()
      await page.evaluate(() => window.scrollTo(0, 600))
      const collapse = button('Collapse sidebar')
      assert.ok((await collapse.boundingBox()).y >= 0)
      await collapse.click()
      assert.equal(await nav.isVisible(), false)
      assert.equal((await page.locator('.surface').boundingBox()).x, 0)
      await page.reload()
      await button('Open sidebar').waitFor()
      assert.equal(await nav.isVisible(), false)
      await page.setViewportSize({ width: 667, height: 375 })
      await button('Open menu').click()
      await button('Close menu').waitFor()
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).overflowY), 'hidden')
      await nav.getByRole('link', { name: 'Sign in' }).scrollIntoViewIfNeeded()
      assert.ok((await button('Close menu').boundingBox()).y >= 0)
      await page.keyboard.press('Escape')
      await nav.waitFor({ state: 'hidden' })
      await page.waitForFunction(() => document.activeElement.getAttribute('aria-label') === 'Open menu')
      await button('Open menu').click()
      await nav.getByRole('link', { name: 'Courses' }).click()
      await page.locator('.course-line').first().waitFor()
      assert.equal(await nav.isVisible(), false)
      await page.setViewportSize({ width: 1366, height: 720 })
      await button('Open sidebar').click()
      await nav.waitFor()
      await page.goto('/topic/sql#quiz')
      const outline = page.getByRole('navigation', { name: 'Course outline' })
      await outline.waitFor()
      await collapse.click()
      assert.equal(await outline.isVisible(), true)
      await page.setViewportSize({ width: 320, height: 640 })
      await outline.waitFor({ state: 'hidden' })
      await button('Course outline').click()
      await page.waitForFunction(() => {
        const panel = document.querySelector('.outline')
        const active = panel?.querySelector('[aria-current="step"]')?.getBoundingClientRect()
        return (
          active &&
          active.top >= panel.getBoundingClientRect().top - 1 &&
          active.bottom <= panel.getBoundingClientRect().bottom + 1
        )
      })
    } finally {
      await browser.close()
    }
  },
)

test(
  'small-screen forms and review controls fit without splitting labels',
  { skip: process.env.TEST_BROWSER !== 'true' },
  async () => {
    const { chromium } = await import('playwright-core')
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
    try {
      const page = await browser.newPage({ baseURL: BASE, viewport: { width: 320, height: 640 } })
      page.setDefaultTimeout(10000)
      await page.goto('/login')
      await page.getByText(/Create one/).click()
      await page.locator('input[type=email]').fill(randomUUID() + '@test.invalid')
      await page.locator('input[type=password]').fill('layout-test-123')
      await page.locator('button[type=submit]').click()
      await page.getByText('Personalize', { exact: true }).click()
      const title = await page.locator('dialog h2').boundingBox()
      const close = await page.locator('dialog [aria-label="Close"]').boundingBox()
      assert.ok(close.x >= title.x + title.width && close.y < title.y + title.height)
      await page.keyboard.press('Escape')
      await page.goto('/review')
      await page.locator('.review-card').click()
      const grades = await page
        .locator('.review-grades button')
        .evaluateAll((buttons) => buttons.map((b) => b.getBoundingClientRect().toJSON()))
      assert.equal(grades.length, 4)
      assert.ok(grades[2].y > grades[0].y && grades.every((r) => r.right <= 320 && r.height <= 46))
      await page.goto('/courses')
      await page.locator('.generate-toggle').click()
      const field = await page.getByLabel('Course topic').boundingBox()
      assert.ok(field.width >= 270 && field.x + field.width <= 320)
      await page.getByRole('searchbox').fill('sql')
      await page.locator('.search-result').first().waitFor()
      await page.getByRole('searchbox').fill('')
      await page.locator('.search-result').first().waitFor({ state: 'hidden' })
    } finally {
      await browser.close()
    }
  },
)

test('desktop and phone coaching flows', { skip: process.env.TEST_BROWSER !== 'true' }, async () => {
  const { chromium } = await import('playwright-core')
  const browser = await chromium.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH || undefined,
  })
  try {
    for (const mobile of [false, true]) {
      const page = await browser.newPage({
        viewport: mobile ? { width: 390, height: 844 } : { width: 1250, height: 900 },
        baseURL: BASE,
      })
      page.setDefaultTimeout(7000)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      if (!mobile) {
        await page.goto('/login')
        await page.getByText(/Create one/).click()
        await page.locator('input[type=email]').fill(randomUUID() + '@test.invalid')
        await page.locator('input[type=password]').fill('quiz-demo-123')
        await page.locator('button[type=submit]').click()
        await page.waitForURL(BASE + '/')
        await page.waitForSelector('.launch')
        await page.waitForFunction(() => document.querySelector('.save-state').textContent === 'Saved')
      }
      await page.goto('/topic/dataviz#quiz')
      const activity = page.locator('.coach-activity').first()
      // A keyboard press on a disabled button is ignored while the position is saving.
      await activity.locator('button:enabled').filter({ hasText: 'Pie' }).first().press('Enter')
      await activity.getByText('Try another').waitFor()
      if (mobile) {
        const main = await page.locator('.desk').boundingBox()
        const button = await page.locator('.tutor-fab').boundingBox()
        assert.ok(main.y + main.height <= button.y)
      }
      await activity.getByText('Try another').click()
      await activity.locator('button').filter({ hasText: 'Line chart' }).click()
      if (!mobile) {
        await activity.getByText('Check mastery').click()
        await activity.locator('button').filter({ hasText: 'Line chart' }).click()
        await activity.getByText('Mastery verified').waitFor()
        await page.goto('/review')
        await page
          .locator('.coach-row')
          .getByText(/Verified/)
          .waitFor()
      } else {
        await activity.getByText('Continue quiz').click()
        await page.getByText('Question 2 of 5').waitFor()
        assert.equal(await activity.getByText(/verified/i).count(), 0)
      }
      assert.deepEqual(errors, [])
      await page.close()
    }
  } finally {
    await browser.close()
  }
})

test(
  'guest import is optional, stays on the current activity and survives a failed save',
  { skip: process.env.TEST_BROWSER !== 'true' },
  async () => {
    const { chromium } = await import('playwright-core')
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
    try {
      for (const bring of [false, true]) {
        const p = await browser.newPage({ baseURL: BASE, viewport: { width: 390, height: 844 } })
        p.setDefaultTimeout(6000)
        const click = (text) => p.getByText(text, { exact: true }).first().click()
        await p.goto('/topic/dataviz#quiz')
        await p.locator('.quiz-opt').filter({ hasText: 'Pie' }).click()
        await click('Continue quiz')
        await p.locator('.footnote a').click()
        await p.getByText(/Create one/).click()
        await p.locator('input[type=email]').fill(randomUUID() + '@test.invalid')
        await p.locator('input[type=password]').fill('new-account-demo')
        await p.locator('button[type=submit]').click()
        await click(bring ? 'Import guest progress' : 'Keep separate')
        await p.getByText(bring ? 'Question 2 of 5' : 'Question 1 of 5').waitFor()
        assert.ok(p.url().endsWith('/topic/dataviz#quiz'))
        await p.goto('/')
        await click('Edit plan')
        await p.getByText('Swap', { exact: true }).first().click()
        await p.locator('.replacement').first().click()
        await p.waitForFunction(() => document.querySelector('.save-state').textContent === 'Saved')
        await p.route('**/api/journey', (r) =>
          r.request().method() === 'PUT'
            ? r.fulfill({ status: 503, json: { error: 'Offline' } })
            : r.continue(),
        )
        await click('Edit plan')
        await click('Postpone')
        await p.getByText('Retry save').waitFor()
        await p.unroute('**/api/journey')
        await click('Retry save')
        await p.waitForFunction(() => document.querySelector('.save-state').textContent === 'Saved')
        await p.reload()
        await p.waitForSelector('.launch')
        await click('Edit plan')
        await p.getByText('Include postponed activities').waitFor()
        await p.close()
      }
    } finally {
      await browser.close()
    }
  },
)

test('redesign switch is independent of coaching and preserves the saved journey', async () => {
  const token = await account()
  const { blank } = await import('../../client/src/data/journey.js')
  await api('/api/journey', { method: 'PUT', token, body: { revision: 0, state: blank() } })
  await stop()
  try {
    process.env.JOURNEY_ENABLED = 'false'
    for (const flag of ['false', 'true']) {
      process.env.COACH_ENABLED = flag
      await start()
      const { json } = await api('/api/content')
      assert.equal(json.journeyEnabled, false)
      assert.equal(json.coachEnabled, flag === 'true')
      assert.equal((await api('/api/journey', { token })).json.revision, 1)
      await stop()
    }
  } finally {
    await stop()
    process.env.JOURNEY_ENABLED = 'true'
    process.env.COACH_ENABLED = 'true'
    await start()
  }
  assert.equal((await api('/api/journey', { token })).json.revision, 1)
})

test('roll back to regular quizzes without losing progress', async () => {
  const token = await account()
  const { json: item } = await coach('start', { itemId: 'q-py-2' }, token)
  await coach('answer', { id: item.id, option: 1 }, token)
  await stop()
  process.env.COACH_ENABLED = 'false'
  try {
    await start()
    const { json: content } = await api('/api/content')
    assert.equal(content.coachEnabled, false)
    assert.ok(content.topics[0].quiz.length)
    if (process.env.TEST_BROWSER === 'true') {
      const { chromium } = await import('playwright-core')
      const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
      try {
        const page = await browser.newPage({ baseURL: BASE })
        page.setDefaultTimeout(6000)
        await page.goto('/topic/dataviz#quiz')
        await page.locator('.quiz-opt').first().click()
        await page.getByText('Continue quiz').click()
        await page.getByText('Question 2 of 5').waitFor()
        assert.equal(await page.locator('.coach-tag').count(), 0)
      } finally {
        await browser.close()
      }
    }
    assert.equal((await api('/api/coach/progress', { token })).status, 404)
    assert.equal((await api('/api/reviews/due', { token })).status, 200)
  } finally {
    await stop()
    process.env.COACH_ENABLED = 'true'
    await start()
  }
  const { json: progress } = await api('/api/coach/progress', { token })
  assert.equal(progress.skills[0].id, 'q-py-2')
})

test('recovery endpoints never disclose or accept reset links without delivery', async () => {
  for (const endpoint of ['request-reset', 'reset']) {
    const response = await api('/api/auth/' + endpoint, {
      method: 'POST', body: { email: 'preview@test.invalid', password: 'invalid-password' },
    })
    assert.equal(response.status, 503)
    assert.equal(response.json.resetLink, undefined)
  }
})

test('built public pages, private metadata and recovery routes', { skip: process.env.TEST_BROWSER !== 'true' }, async () => {
  const titles = new Set()
  const { topics } = (await api('/api/content')).json
  for (const path of ['/', '/courses', '/terms', '/cookies', '/privacy', '/reference', ...topics.map(t => '/topic/' + t.id)]) {
    const response = await fetch(BASE + path)
    assert.equal(response.status, 200, path)
    const html = await response.text()
    const title = html.match(/<title>(.+)<\/title>/)?.[1]
    assert.ok(title && !titles.has(title), path)
    titles.add(title)
    assert.match(html, /name="description" content="[^"]+"/)
    assert.match(html, /property="og:image" content="[^"]*\/social.png"/)
  }
  for (const path of ['/search?q=private-phrase', '/settings', '/topic/custom-123', '/dashboard', '/review', '/login']) {
    const response = await fetch(BASE + path)
    assert.equal(response.status, 200)
    const html = await response.text()
    assert.match(html, /name="robots" content="noindex"/)
    assert.doesNotMatch(html, /private-phrase|custom-123|rel="canonical"/)
  }
  assert.equal((await fetch(BASE + '/courses/')).status, 200)
  assert.equal((await fetch(BASE + '/topic/not-a-course')).status, 404)
  assert.equal((await fetch(BASE + '/unlisted')).status, 404)
  assert.equal((await api('/api/missing')).status, 404)
  const sitemap = await (await fetch(BASE + '/sitemap.xml')).text()
  assert.match(sitemap, /<urlset /)
  assert.doesNotMatch(sitemap, /custom-|settings|search|dashboard|review|login|localhost|127\.0\.0\.1/)
})

test('storage choice, keyboard, reduced motion and missing-page recovery', { skip: process.env.TEST_BROWSER !== 'true' }, async () => {
  const { chromium } = await import('playwright-core')
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined })
  try {
    const p = await browser.newPage({baseURL: BASE, viewport: {width: 320, height: 740}, reducedMotion: 'reduce'})
    p.setDefaultTimeout(8000)
    const counts = () => p.evaluate(() => JSON.parse(localStorage.getItem('daa-study-totals')))
    const visit = async path => {
      await p.goto(path)
      await p.waitForSelector('main h1')
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, path)
    }
    await visit('/topic/sql')
    assert.equal(await counts(), null)
    await p.getByRole('button', {name: 'Essential only'}).click()
    await visit('/review')
    assert.equal(await counts(), null)
    await p.getByRole('link', {name: 'Cookies and storage'}).click()
    await p.waitForFunction(() => document.title.startsWith('Cookies and storage'))
    await p.getByRole('button', {name: 'Allow analytics'}).click()
    await visit('/topic/dataviz#quiz')
    await p.locator('.quiz-opt:enabled').filter({ hasText: 'Line' }).first().press('Enter')
    const mark = p.locator('.coach-next .success-mark')
    await mark.waitFor()
    assert.equal(await mark.evaluate(el => getComputedStyle(el).animationName), 'none')
    await visit('/review')
    assert.deepEqual(await counts(), { courses: 1, reviews: 1 })
    await visit('/cookies')
    await p.getByRole('button', {name: 'Essential only'}).click()
    await visit('/topic/sql')
    assert.equal(await counts(), null)
    await visit('/missing')
    await p.getByRole('link', {name: 'Browse courses'}).click()
    await p.waitForFunction(() => document.title.startsWith('Courses'))
    await p.locator('.tutor-fab').press('Enter')
    await p.getByRole('dialog', { name: 'AI tutor' }).waitFor()
    await p.keyboard.press('Escape')
    await p.waitForSelector('.tutor-fab:focus-visible')
    assert.equal(await p.locator('.tutor-fab').evaluate(el => getComputedStyle(el).outlineStyle), 'solid')
  } finally {
    await browser.close()
  }
})
