// Local preview only. Configure the environment before loading any providers.
import { randomBytes } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const model = process.env.OLLAMA_MODEL || 'qwen3:4b-instruct-2507-q4_K_M'
const url = 'http://127.0.0.1:11434'
Object.assign(process.env, {
  BIND_HOST: '127.0.0.1',
  PORT: process.env.PORT || '3920',
  JWT_SECRET: process.env.JWT_SECRET || randomBytes(32).toString('hex'),
  OLLAMA_URL: url,
  COACH_OLLAMA_URL: url,
  OLLAMA_MODEL: model,
  OLLAMA_TRACK_MODEL: model,
  COACH_TIMEOUT_MS: '15000',
  LOCAL_PRACTICE_TIMEOUT_MS: '60000',
  OLLAMA_KEEP_ALIVE: '15m',
  COACH_ENABLED: 'true',
  COACH_CLOUD: 'off',
  JOURNEY_ENABLED: 'true',
})
for (const key of ['GEMINI_API_KEY', 'GROK_API_KEY', 'XAI_API_KEY']) delete process.env[key]

// Only start an existing, explicitly configured preview cluster on loopback.
const { LOCAL_PG_DATA, LOCAL_PG_BIN, LOCAL_OLLAMA_BIN } = process.env
if (LOCAL_PG_DATA && LOCAL_PG_BIN) {
  const db = new URL(process.env.DATABASE_URL)
  if (db.hostname !== '127.0.0.1' || !db.port)
    throw new Error('Local PostgreSQL requires a loopback address and port.')
  const pg = (command, args) =>
    execFileSync(join(LOCAL_PG_BIN, command), args, {
      windowsHide: true,
      stdio: 'ignore',
    })
  try {
    pg('pg_isready', ['-h', db.hostname, '-p', db.port, '-U', db.username, '-d', db.pathname.slice(1)])
  } catch (error) {
    if (error.status !== 2) throw error
    pg('pg_ctl', [
      '-D',
      LOCAL_PG_DATA,
      '-l',
      join(LOCAL_PG_DATA, 'preview.log'),
      '-o',
      '-h 127.0.0.1 -p ' + db.port,
      '-w',
      'start',
    ])
  }
}

const { tutorStatus } = await import('./services/tutor.js')
let status = await tutorStatus()
if (!status.available && LOCAL_OLLAMA_BIN) {
  const service = spawn(LOCAL_OLLAMA_BIN, ['serve'], {
    windowsHide: true,
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, OLLAMA_HOST: '127.0.0.1:11434', OLLAMA_NO_CLOUD: '1' },
  })
  service.on('error', (err) => console.warn('Could not start Ollama.', err.message))
  service.unref()
  for (let attempt = 0; !status.available && attempt < 15; attempt++) {
    await delay(1000)
    status = await tutorStatus()
  }
}
if (!status.available) console.warn('Start Ollama on ' + url + ' to enable local generation.')
else if (!status.installed) console.warn('Missing model. Run ollama pull ' + model)
else {
  console.log('Warming up ' + model + ' with cloud fallback disabled.')
  // Load in the background. A cold CUDA startup can outlast an interactive request.
  fetch(url + '/api/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: false, keep_alive: process.env.OLLAMA_KEEP_ALIVE }),
    signal: AbortSignal.timeout(300000),
  })
    .then(async (response) => {
      if (!response.ok) throw Error('Ollama HTTP ' + response.status)
      await response.json()
      console.log('Local model ready.')
    })
    .catch((err) => console.warn('Could not warm up the local model.', err.message))
}
await import('./index.js')
