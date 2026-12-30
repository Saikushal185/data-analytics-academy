// Serves the assembled, public content payload (no answer keys).
import { Router } from 'express'
import { coachEnabled } from '../services/coachAI.js'
import { publicContent } from '../content/index.js'

const router = Router()
router.get('/', (_req, res) => res.json({
  ...publicContent,
  coachEnabled,
  courseCloudEnabled: !!(process.env.GEMINI_API_KEY || process.env.GROK_API_KEY || process.env.XAI_API_KEY),
  coachCloudEnabled: process.env.COACH_CLOUD !== 'off' &&
    !!(process.env.GEMINI_API_KEY || process.env.GROK_API_KEY || process.env.XAI_API_KEY),
  journeyEnabled: process.env.JOURNEY_ENABLED !== 'false'
}))
export default router
