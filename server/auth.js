// Authentication: register/login with bcrypt + JWT, plus requireAuth middleware.
import { Router } from 'express'
import bcrypt from 'bcryptjs'
import jwt from 'jsonwebtoken'
import db from './db.js'

const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me'
const TOKEN_TTL = '30d'

export function signToken(user) {
  return jwt.sign({ id: user.id, email: user.email }, SECRET, { expiresIn: TOKEN_TTL })
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) return res.status(401).json({ error: 'Missing token' })
  try {
    req.user = jwt.verify(token, SECRET)
    next()
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' })
  }
}

const router = Router()

router.post('/register', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase()
  const password = String(req.body.password || '')
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' })
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' })

  const exists = await db.prepare('SELECT id FROM users WHERE email = ?').get(email)
  if (exists) return res.status(409).json({ error: 'An account with that email already exists' })

  const hash = bcrypt.hashSync(password, 10)
  const info = await db.prepare('INSERT INTO users (email, password_hash) VALUES (?, ?)').run(email, hash)
  const user = { id: info.lastInsertRowid, email }
  res.json({ token: signToken(user), email })
})

router.post('/login', async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase()
  const password = String(req.body.password || '')
  const user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email)
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' })
  }
  res.json({ token: signToken(user), email: user.email })
})

// No private delivery channel is configured. Never send recovery credentials
// to an unauthenticated requester or accept old links issued that way.
router.post(['/request-reset', '/reset'], (_req, res) => {
  res.status(503).json({ error: 'Password reset by email is unavailable.' })
})

export default router
