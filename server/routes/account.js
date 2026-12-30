// Account management: change password, delete account. All require auth.
import { Router } from 'express'
import bcrypt from 'bcryptjs'
import db from '../db.js'
import { requireAuth } from '../auth.js'

const router = Router()
router.use(requireAuth)

router.post('/change-password', async (req, res) => {
  const current = String(req.body.currentPassword || '')
  const next = String(req.body.newPassword || '')
  if (next.length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters' })
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)
  if (!user || !bcrypt.compareSync(current, user.password_hash))
    return res.status(401).json({ error: 'Current password is incorrect' })
  await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(next, 10), req.user.id)
  res.json({ ok: true })
})

router.delete('/', async (req, res) => {
  // Older installations predate foreign keys on the course and award tables.
  const erase = db.transaction(async tx => {
    for (const table of ['custom_srs_cards','custom_quiz_questions','custom_lessons','custom_modules',
      'custom_tracks','progress','xp_events','badges','quiz_attempts','reviews','activity','skills',
      'user_prefs','reset_tokens','certificates']) {
      await tx.prepare('DELETE FROM '+table+' WHERE user_id = ?').run(req.user.id)
    }
    await tx.prepare('DELETE FROM users WHERE id = ?').run(req.user.id)
  })
  try {await erase();res.json({ok:true})}
  catch {res.status(503).json({error:'Account deletion failed. Please retry.'})}
})

export default router
