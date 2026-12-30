import { Router } from 'express'
import { randomUUID } from 'node:crypto'
import { pool } from '../db.js'
import { requireAuth } from '../auth.js'
import { resolveSkill } from '../services/coachCatalog.js'
import { chooseActivity, generatePractice, generateLocalPractice, coachEnabled } from '../services/coachAI.js'

const router = Router()
const guests = new Map()
const limits = new Map()
const expired = () => Date.now() - 1000 * 60 * 45
const fail = (status, message) => {
  throw Object.assign(Error(message), { status })
}
const route = (fn) => async (req, res) => {
  try {
    res.json(await fn(req, req.user?.id))
  } catch (err) {
    if (!err.status) console.error('Coach request failed', err.code || err.name)
    res.status(err.status || 503).json({ error: err.status ? err.message : 'Coach unavailable. Try again.' })
  }
}

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (!coachEnabled) return res.sendStatus(404)
  if (req.headers.authorization) return requireAuth(req, res, next)
  next()
})

setInterval(() => {
  for (const [key, row] of guests) if (row.created_at < expired()) guests.delete(key)
  for (const [key, bucket] of limits) if (bucket.end <= Date.now()) limits.delete(key)
}, 60000).unref()

function limit(key, max) {
  let bucket = limits.get(key)
  if (!bucket || bucket.end <= Date.now()) {
    bucket = { n: 0, end: Date.now() + 60000 }
    limits.set(key, bucket)
  }
  if (++bucket.n > max) fail(429, 'Take a short break before requesting more practice.')
}
const one = async (sql, args, db = pool) => (await db.query(sql, args)).rows[0]
const owned = (uid) => {
  if (!uid) fail(401, 'Sign in to save coaching progress.')
}
async function skillFor(id, uid) {
  const skill = typeof id === 'string' && (await resolveSkill(id, uid))
  if (!skill) fail(404, 'Question unavailable.')
  return skill
}
function present(row) {
  const { q, options, kind, level, mode, reason, lessonId, skill } = row.question
  return { id: row.id, topic: row.question.topic, q, options, kind, level, mode, reason, lessonId, skill }
}

async function issue(uid, skill, question, parent = null, due = null) {
  const id = randomUUID()
  const skillId = skill.base.id
  question = { ...question, topic: skill.topic, skill: skill.skill, lessonId: skill.lessonId }
  if (!uid) {
    if (guests.size >= 3000) guests.delete(guests.keys().next().value)
    const row = { id, question, skill_id: skillId, created_at: Date.now(), parent_id: parent }
    guests.set(id, row)
    if (parent && guests.has(parent)) guests.get(parent).child = row
    return present(row)
  }
  const row = await one(
    `INSERT INTO coach_attempts(id,user_id,skill_id,track_id,question,parent_id,review_due)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING RETURNING *`,
    [id, uid, skillId, skill.customId, question, parent, due]
  )
  if (row) return present(row)
  const existing = await one(
    'SELECT * FROM coach_attempts WHERE user_id=$1 AND skill_id=$2 AND (parent_id=$3 OR review_due=$4)',
    [uid, skillId, parent, due]
  )
  if (!existing || existing.outcome) fail(409, 'This activity is complete. Refresh to see your progress.')
  return present(existing)
}

async function attempt(id, uid, db) {
  if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) fail(400, 'Invalid attempt.')
  const row = uid
    ? await one(
        'SELECT * FROM coach_attempts WHERE id=$1 AND user_id=$2' + (db ? ' FOR UPDATE' : ''),
        [id, uid],
        db
      )
    : guests.get(id)
  if (!row || (!uid && row.created_at < expired())) fail(404, 'This session expired. Start a new question.')
  return row
}
const levels = ['Foundation', 'Core', 'Challenge']
const snapshot = (uid, id, db) =>
  one(
    'SELECT * FROM coach_skills WHERE user_id=$1 AND skill_id=$2' + (db ? ' FOR UPDATE' : ''),
    [uid, id],
    db
  )
// Keep assessment IDs across sessions, but bound the recent practice history.
async function shown(uid, id) {
  if (!uid) return []
  const result = await pool.query(
    `
    (SELECT question FROM coach_attempts WHERE user_id=$1 AND skill_id=$2
      AND question->>'kind' = 'check')
    UNION ALL
    (SELECT question FROM coach_attempts WHERE user_id=$1 AND skill_id=$2
      AND question->>'kind' IN ('practice','generated','recall')
      ORDER BY created_at DESC LIMIT 24)`,
    [uid, id]
  )
  return result.rows.map((r) => r.question)
}
const consent = async (uid, track) =>
  !!(await one('SELECT coach_cloud FROM custom_tracks WHERE id=$1 AND user_id=$2', [track, uid]))?.coach_cloud

router.get('/attempt/:id', requireAuth, route(async (req, uid) => {
  const row = await attempt(req.params.id, uid)
  await skillFor(row.skill_id, uid)
  return { question: present(row), skill:row.skill_id, picked:row.picked, result:row.outcome }
}))

router.get(
  '/progress',
  requireAuth,
  route(async (_, uid) => {
    const records = await pool.query(
      `SELECT skill_id AS id,label,level,verified_at AS "verifiedAt",due_at AS "dueAt",
    due_at<=now() AS due FROM coach_skills WHERE user_id=$1 ORDER BY due_at`,
      [uid]
    )
    const prefs = await pool.query('SELECT id FROM custom_tracks WHERE user_id=$1 AND coach_cloud', [uid])
    return { skills: records.rows, cloudCourses: prefs.rows.map((r) => r.id) }
  })
)
router.put(
  '/permission',
  requireAuth,
  route(async ({ body }, uid) => {
    if (!Number.isInteger(body.trackId) || typeof body.allow !== 'boolean') fail(400, 'Invalid choice.')
    const r = await one('UPDATE custom_tracks SET coach_cloud=$1 WHERE user_id=$2 AND id=$3 RETURNING id', [
      body.allow,
      uid,
      body.trackId,
    ])
    if (!r) fail(404, 'Course unavailable.')
    return { allow: body.allow }
  })
)

router.post(
  '/start',
  route(async (req, uid) => {
    limit('open:' + (uid || req.ip), 90)
    const skill = await skillFor(req.body.itemId, uid)
    if (!req.body.review) return issue(uid, skill, { ...skill.base, kind: 'base' })
    owned(uid)
    const state = await snapshot(uid, skill.base.id)
    if (!state || state.due_at > new Date()) fail(409, 'This review is no longer due.')
    const seen = await shown(uid, skill.base.id)
    const check = skill.variants.find((v) => !seen.some((s) => s.id === v.id))
    let q = check || (skill.practice && !seen.some((s) => s.id === skill.practice.id) && skill.practice)
    if (!q) {
      limit('ai:' + uid, 15)
      q = await generatePractice(skill, levels[state.level], seen.map((s) => s.q).concat(skill.base.q), () =>
        consent(uid, skill.customId)
      )
    }
    // A repeated recall exercise is labelled and cannot grant verification.
    q ||= { ...(skill.practice || skill.base), kind: 'recall' }
    return issue(uid, skill, { ...q, level: levels[state.level] }, null, state.due_at)
  })
)

async function grade(body, uid, db) {
  const row = await attempt(body.id, uid, db)
  if (row.outcome) return row.outcome
  const q = row.question
  if (!Number.isInteger(body.option) || body.option < 0 || body.option >= q.options.length)
    fail(400, 'Select an available answer.')
  const skill = await skillFor(row.skill_id, uid)
  const source =
    q.kind === 'base' ? skill.base : q.kind === 'check' ? skill.variants.find((v) => v.id === q.id) : q
  if (
    !source ||
    source.q !== q.q ||
    source.answer !== q.answer ||
    JSON.stringify(source.options) !== JSON.stringify(q.options)
  )
    fail(409, 'The question changed. Start again.')
  const correct = body.option === source.answer
  const verified = !!uid && q.kind === 'check' && correct
  let previous = row.parent_id && guests.get(row.parent_id)?.outcome
  if (uid) {
    // Serialize first attempts on this skill as well as subsequent updates.
    await db.query('SELECT pg_advisory_xact_lock($1,hashtext($2))', [uid, row.skill_id])
    previous = await snapshot(uid, row.skill_id, db)
    if (row.review_due && previous?.due_at.getTime() !== row.review_due.getTime())
      fail(409, 'This review was already updated. Refresh your reviews.')
  }
  const misses = correct ? 0 : (previous?.misses || 0) + 1
  const level = Math.max(0, Math.min(2, (previous?.level ?? 1) + (correct ? 1 : -1)))
  const outcome = {
    correct,
    canVerify: skill.variants.length > 0,
    answer: source.answer,
    why: source.why,
    verified,
    level,
    misses,
    mastered: verified || !!previous?.verified_at,
  }
  if (!uid) {
    if (row.outcome) return row.outcome
    row.outcome = outcome
    row.picked = body.option
    return outcome
  }
  const interval = !correct
    ? 1
    : row.review_due
      ? Math.min(45, Math.max(6, previous.interval_days * 2))
      : previous?.interval_days || 1
  const date =
    previous && !row.review_due && correct ? previous.due_at : new Date(Date.now() + interval * 86400000)
  const saved = await one(
    `INSERT INTO coach_skills(user_id,skill_id,track_id,label,level,misses,verified_at,due_at,interval_days)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(user_id,skill_id) DO UPDATE SET
    level=excluded.level,misses=excluded.misses,verified_at=COALESCE(coach_skills.verified_at,excluded.verified_at),
    due_at=excluded.due_at,interval_days=excluded.interval_days RETURNING due_at`,
    [
      uid,
      row.skill_id,
      skill.customId,
      skill.skill,
      level,
      misses,
      verified ? new Date() : null,
      date,
      interval,
    ],
    db
  )
  outcome.dueAt = saved.due_at.toISOString()
  if (q.kind === 'base') {
    await db.query('INSERT INTO quiz_attempts(user_id,item_id,topic_id,correct) VALUES($1,$2,$3,$4)', [
      uid,
      row.skill_id,
      skill.topic,
      +correct,
    ])
  }
  await db.query('UPDATE coach_attempts SET outcome=$2,picked=$3,answered_at=now() WHERE id=$1', [
    row.id,
    outcome,
    body.option,
  ])
  return outcome
}

router.post(
  '/answer',
  route(async ({ body }, uid) => {
    if (!uid) return grade(body)
    const db = await pool.connect()
    try {
      await db.query('BEGIN')
      const outcome = await grade(body, uid, db)
      await db.query('COMMIT')
      return outcome
    } catch (e) {
      await db.query('ROLLBACK')
      throw e
    } finally {
      db.release()
    }
  })
)

// A learner-requested exercise is separate from the coach's suggested next
// step. It cannot consume an independent check or count as a base attempt.
router.post(
  '/practice',
  route(async (req, uid) => {
    const row = await attempt(req.body.id, uid)
    if (!row.outcome) fail(409, 'Answer the question first.')
    limit('ai:' + (uid || req.ip), 15)
    const skill = await skillFor(row.skill_id, uid)
    const seen = await shown(uid, row.skill_id)
    const level = levels[row.outcome.level]
    const question = await generateLocalPractice(skill, level, [
      skill.base.q, row.question.q, ...seen.map(s => s.q),
    ])
    if (!question) fail(503, 'No new question passed the local checks. Try again or continue the quiz.')
    return issue(uid, skill, { ...question, level, mode: 'local' })
  })
)

router.post(
  '/next',
  route(async (req, uid) => {
    const row = await attempt(req.body.id, uid)
    if (!row.outcome) fail(409, 'Answer the question first.')
    const existing = uid
      ? await one('SELECT * FROM coach_attempts WHERE parent_id=$1 AND user_id=$2', [row.id, uid])
      : row.child
    if (existing) return existing.outcome ? { action: 'continue' } : present(existing)
    limit('ai:' + (uid || req.ip), 15)
    const skill = await skillFor(row.skill_id, uid)
    const seen = await shown(uid, row.skill_id)
    const { correct, misses, level, mastered } = row.outcome
    const check = uid && correct && !mastered && skill.variants.find((v) => !seen.some((s) => s.id === v.id))
    const canPractice =
      skill.practice && row.question.kind === 'base' && !seen.some((s) => s.id === skill.practice.id)
    const allowed = ['explain', 'practice', 'continue']
    if (skill.lessonId) allowed.push('lesson')
    if (check) allowed.push('check')
    const fallback = check ? 'check' : misses >= 2 && skill.lessonId ? 'lesson' : 'practice'
    const context = {
      skill: skill.skill,
      level: levels[level],
      correct,
      misses,
      mastered,
      ...(row.question.kind === 'check'
        ? {}
        : { prompt: row.question.q, selection: row.question.options[row.picked] }),
    }
    const decision = await chooseActivity(context, allowed, fallback)
    const { action, mode, reason } = decision
    let q
    if (action === 'check') q = check
    if (action === 'practice') {
      q = canPractice
        ? skill.practice
        : await generatePractice(
            skill,
            levels[level],
            [skill.base.q, row.question.q, ...seen.map((s) => s.q)],
            () => consent(uid, skill.customId)
          )
    }
    if (!q)
      return {
        action: action === 'practice' ? (skill.lessonId ? 'lesson' : 'explain') : action,
        mode,
        reason,
        lessonId: skill.lessonId,
        why: skill.base.why,
      }
    return issue(uid, skill, { ...q, level: levels[level], mode, reason }, row.id)
  })
)

export default router
