// Per-user progress: list, mark complete, unmark. All require auth.
import { Router } from 'express'
import db, { pool } from '../db.js'
import { requireAuth } from '../auth.js'
import { awardCompletion, revokeCompletion, recordQuizAttempt, getStats } from '../services/awards.js'

const router = Router()
router.use(requireAuth)

// Report a failed read or write so the learner can retry without losing their place.
const handle = (fn) => async (req, res) => {
  res.set('Cache-Control', 'no-store')
  try {
    await fn(req, res)
  } catch (err) {
    console.error('Progress unavailable', err.code || err.name)
    res.status(503).json({ error: 'Progress unavailable. Please retry.' })
  }
}
async function list(uid) {
  const { rows } = await pool.query('SELECT item_id FROM progress WHERE user_id = $1', [uid])
  return rows.map((r) => r.item_id)
}

router.get(
  '/',
  handle(async (req, res) => {
    res.json({ items: await list(req.user.id) })
  }),
)

router.put(
  '/:itemId',
  handle(async (req, res) => {
    const newRow = await pool.query(
      'INSERT INTO progress (user_id, item_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [req.user.id, req.params.itemId],
    )
    // Optional quiz-attempt signal from the client (for accuracy stats).
    if (typeof req.body?.correct === 'boolean')
      await recordQuizAttempt(req.user.id, req.params.itemId, req.body.correct)
    const award =
      newRow.rowCount > 0
        ? await awardCompletion(req.user.id, req.params.itemId)
        : { xpAwarded: 0, newBadges: [] }
    res.json({ ok: true, ...award, stats: await getStats(req.user.id) })
  }),
)

router.delete(
  '/:itemId',
  handle(async (req, res) => {
    await pool.query('DELETE FROM progress WHERE user_id = $1 AND item_id = $2', [
      req.user.id,
      req.params.itemId,
    ])
    await revokeCompletion(req.user.id, req.params.itemId)
    res.json({ ok: true, stats: await getStats(req.user.id) })
  }),
)

// Record a quiz answer (right or wrong) for accuracy / weak-area stats.
router.post('/attempt', async (req, res) => {
  if (typeof req.body?.correct === 'boolean')
    await recordQuizAttempt(req.user.id, String(req.body.itemId), req.body.correct)
  res.json({ ok: true })
})

// Bulk merge — used to sync localStorage progress on first login.
router.post(
  '/merge',
  handle(async (req, res) => {
    const items = Array.isArray(req.body.items) ? req.body.items : []
    const tx = db.transaction(async (txDb, ids) => {
      const stmt = txDb.prepare('INSERT OR IGNORE INTO progress (user_id, item_id) VALUES (?, ?)')
      for (const id of ids) {
        const r = await stmt.run(req.user.id, String(id))
        if (r.changes > 0) await awardCompletion(req.user.id, String(id))
      }
    })
    await tx(items)
    res.json({ items: await list(req.user.id), stats: await getStats(req.user.id) })
  }),
)

export default router
