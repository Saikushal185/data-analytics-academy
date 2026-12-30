// Express entry point. Mounts API routes and (in production) serves the built client.
import { pool } from './db.js'
import express from 'express'
import cors from 'cors'
import { fileURLToPath } from 'url'
import { dirname, join } from 'path'
import { existsSync } from 'fs'

import authRouter from './auth.js'
import journeyRouter from './routes/journey.js'
import progressRouter from './routes/progress.js'
import contentRouter from './routes/content.js'
import sqlRouter from './routes/sql.js'
import meRouter from './routes/me.js'
import tutorRouter from './routes/tutor.js'
import accountRouter from './routes/account.js'
import reviewsRouter from './routes/reviews.js'
import coachRouter from './routes/coach.js'
import tracksRouter from './routes/tracks.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const app = express()
const PORT = process.env.PORT || 3001

app.use(cors())
app.use(express.json({ limit: '50mb', extended: true }))

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1')
    res.json({ ok: true })
  } catch {
    res.status(503).json({ ok: false, error: 'Database unavailable' })
  }
})
app.use('/api/auth', authRouter)
app.use('/api/journey', journeyRouter)
app.use('/api/progress', progressRouter)
app.use('/api/content', contentRouter)
app.use('/api/sql', sqlRouter)
app.use('/api/me', meRouter)
app.use('/api/tutor', tutorRouter)
app.use('/api/account', accountRouter)
app.use('/api/reviews', reviewsRouter)
app.use('/api/tracks', tracksRouter)
app.use('/api/coach', coachRouter)
// Serve the built client in production (npm run build → client/dist).
const dist = join(__dirname, '..', 'client', 'dist')
if (existsSync(dist)) {
  app.use(express.static(dist))
  app.get('*', (_req, res) => res.sendFile(join(dist, 'index.html')))
}

app.listen(PORT, process.env.BIND_HOST || undefined, () => console.log(`API listening on http://localhost:${PORT}`))
