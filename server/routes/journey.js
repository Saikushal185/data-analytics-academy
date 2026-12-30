import { Router } from 'express'
import { pool } from '../db.js'
import { requireAuth } from '../auth.js'
import { chooseActivity, coachEnabled } from '../services/coachAI.js'
import { publicContent } from '../content/index.js'

const router = Router()
const read = async (uid) =>
  (await pool.query('SELECT revision,state FROM learning_journeys WHERE user_id=$1', [uid])).rows[0] || {
    revision: 0,
    state: {},
  }

function handle(fn) {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store')
    try {
      await fn(req, res)
    } catch (err) {
      console.error('Journey error', err.code || err.name)
      res.status(503).json({ error: 'Learning plan unavailable. Please retry.' })
    }
  }
}

// Navigation and daily participation are independent of grades, awards and mastery.
const record = (x) => x && typeof x === 'object' && !Array.isArray(x)
const string = (x) => typeof x === 'string' && x.length > 0 && x.length <= 200
const index = (n) => n == null || (Number.isSafeInteger(n) && n >= 0)
const validAnswers = (answers) =>
  record(answers) &&
  Object.values(answers).every(
    (a) =>
      record(a) &&
      typeof a.correct === 'boolean' &&
      Number.isInteger(a.picked) &&
      Number.isInteger(a.answer) &&
      (a.why == null || typeof a.why === 'string'),
  )
function valid(state, topics) {
  if (!record(state) || !record(state.profile) || !record(state.positions)) return false
  const { profile, plan, positions, last } = state
  if (
    !['new', 'skipped', 'ready'].includes(profile.status) ||
    !Number.isInteger(profile.minutes) ||
    profile.minutes < 5 ||
    profile.minutes > 180 ||
    !Array.isArray(profile.topics) ||
    !profile.topics.every((id) => topics.has(id)) ||
    !string(profile.goal) ||
    !string(profile.level) ||
    !string(profile.zone)
  )
    return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: profile.zone })
  } catch {
    return false
  }
  if (
    plan &&
    (!Array.isArray(plan.steps) ||
      plan.steps.length > 40 ||
      !/^\d{4}-\d\d-\d\d$/.test(plan.day) ||
      !Array.isArray(plan.deferred) ||
      !plan.deferred.every(string) ||
      !plan.steps.every(
        (s) =>
          record(s) &&
          topics.has(s.topic) &&
          string(s.key) &&
          string(s.id) &&
          s.key === s.topic + '/' + s.id &&
          typeof s.title === 'string' &&
          typeof s.type === 'string' &&
          (s.reason == null || typeof s.reason === 'string') &&
          Number.isFinite(s.minutes) &&
          s.minutes > 0 &&
          typeof s.done === 'boolean',
      ) ||
      new Set(plan.steps.map((s) => s.key)).size !== plan.steps.length)
  )
    return false
  if (last != null && (!string(last) || !Object.hasOwn(positions, last))) return false
  return Object.entries(positions).every(
    ([key, p]) =>
      record(p) &&
      topics.has(p.topic) &&
      string(p.id) &&
      key === p.topic + '/' + p.id &&
      index(p.index) &&
      index(p.section) &&
      (p.draft == null || typeof p.draft === 'string') &&
      (p.title == null || typeof p.title === 'string') &&
      (p.answers == null || validAnswers(p.answers)),
  )
}

router.use(requireAuth)
router.get(
  '/',
  handle(async (req, res) => res.json(await read(req.user.id))),
)
router.put(
  '/',
  handle(async (req, res) => {
    const uid = req.user.id
    const { revision, state } = req.body
    if (!Number.isInteger(revision) || revision < 0 || Buffer.byteLength(JSON.stringify(req.body)) > 1000000)
      return res.status(400).json({ error: 'Invalid plan or save too large.' })
    const custom = await pool.query('SELECT id FROM custom_tracks WHERE user_id=$1', [uid])
    const topics = new Set([
      ...publicContent.topics.map((t) => t.id),
      ...custom.rows.map((t) => 'custom-' + t.id),
    ])
    if (!valid(state, topics))
      return res.status(400).json({ error: 'This activity is unavailable. Refresh your plan.' })
    const refs = Object.values(state.positions).filter((p) => p.attempt)
    if (refs.length) {
      const owned = await pool.query(
        'SELECT id,skill_id FROM coach_attempts WHERE user_id=$1 AND id::text=ANY($2::text[])',
        [uid, refs.map((p) => p.attempt)],
      )
      if (!refs.every((p) => owned.rows.some((r) => r.id === p.attempt && r.skill_id === p.skill)))
        return res.status(400).json({ error: 'This quiz has changed. Refresh your plan.' })
    }
    const result =
      revision === 0
        ? await pool.query(
            'INSERT INTO learning_journeys(user_id,state) VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING revision',
            [uid, state],
          )
        : await pool.query(
            'UPDATE learning_journeys SET state=$2, revision=revision+1 WHERE user_id=$1 AND revision=$3 RETURNING revision',
            [uid, state, revision],
          )
    if (!result.rowCount)
      return res.status(409).json({ error: 'Another device updated your plan.', ...(await read(uid)) })
    res.json(result.rows[0])
  }),
)

// The local model can recommend an emphasis, never a grade, link or write operation.
router.post(
  '/balance',
  handle(async (req, res) => {
    const { state } = await read(req.user.id)
    const { minutes } = req.body
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 180) return res.sendStatus(400)
    const { rows } = await pool.query(
      'SELECT count(*)::int AS due FROM coach_skills WHERE user_id=$1 AND due_at<=now()',
      [req.user.id],
    )
    const unfinished = Object.values(state.positions || {}).filter((p) => !p.finished).length
    const choices = ['learn', 'practice']
    if (unfinished) choices.unshift('resume')
    if (rows[0].due) choices.unshift('review')
    const picked = coachEnabled
      ? await chooseActivity({ minutes, unfinished, due: rows[0].due }, choices, choices[0])
      : { action: choices[0], mode: 'rules' }
    res.json({ action: picked.action, mode: picked.mode })
  }),
)
export default router
