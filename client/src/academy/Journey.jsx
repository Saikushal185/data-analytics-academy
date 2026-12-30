import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { api, getToken } from '../api.js'
import { useAuth } from '../components/AuthContext.jsx'
import { useProgress, KEY } from '../components/ProgressContext.jsx'
import { useContent } from '../components/ContentContext.jsx'
import { blank, studyDay, removeTopic } from '../data/journey.js'

const Context = createContext(null)
const guestKey = 'daa-guest-journey-v1'
export const useJourney = () => useContext(Context)
function local(key) {
  try {
    return JSON.parse(localStorage.getItem(key))
  } catch {
    return null
  }
}
function normalize(state, content) {
  let next = state?.profile ? state : blank()
  if (!content.coachEnabled && next.plan?.steps.some((s) => s.type === 'Review' && !s.done)) {
    next = {
      ...next,
      plan: { ...next.plan, steps: next.plan.steps.filter((s) => s.type !== 'Review' || s.done) },
    }
  }
  const ids = new Set(content.topics.map((t) => t.id))
  for (const id of new Set([
    ...Object.values(next.positions).map((a) => a.topic),
    ...next.profile.topics,
    ...(next.plan?.steps || []).map((a) => a.topic),
  ])) {
    if (!ids.has(id)) next = removeTopic(next, id)
  }
  if (next.plan?.day !== studyDay(next.profile.zone)) next = { ...next, plan: null }
  return next
}

export default function Journey({ children }) {
  const content = useContent()
  const { ready, importGuest, refreshProgress } = useProgress()
  const { isAuthed, logout } = useAuth()
  const [owner] = useState(getToken)
  const [data, render] = useState(null)
  const [skills, setSkills] = useState([])
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [offer, setOffer] = useState(false)
  const [conflict, setConflict] = useState(null)
  const [generation, setGeneration] = useState(0)
  const current = useRef(null),
    revision = useRef(0),
    writing = useRef(false),
    pending = useRef(null)
  const mounted = useRef(true)
  const guest = local(guestKey)
  const guestCount = Object.keys(local(KEY) || {}).length

  function accept(snapshot) {
    revision.current = snapshot.revision
    current.current = normalize(snapshot.state, content)
    render(current.current)
  }
  async function refreshSkills() {
    if (isAuthed && content.coachEnabled) {
      try {
        setSkills((await api.coachProgress()).skills)
      } catch {
        /* keep the last confirmed review schedule */
      }
    }
  }
  useEffect(() => {
    let live = true
    mounted.current = true
    async function init() {
      try {
        const [saved] = await Promise.all([
          isAuthed ? api.journey() : { revision: 0, state: guest },
          refreshSkills(),
        ])
        if (!live) return
        accept(saved)
        if (
          isAuthed &&
          !sessionStorage.getItem('daa-declined-' + owner?.slice(-12)) &&
          (guestCount || guest?.last || guest?.profile.status === 'ready')
        )
          setOffer(true)
      } catch (e) {
        if (live) setProblem(e.message)
      }
    }
    init()
    return () => {
      live = false
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    async function refresh() {
      if (!current.current || pending.current || writing.current || conflict || owner !== getToken() || offer)
        return
      const previous = current.current
      try {
        const snapshot = isAuthed ? await api.journey() : { revision: 0, state: local(guestKey) }
        if (!mounted.current || previous !== current.current || pending.current) return
        if (
          snapshot.revision > revision.current ||
          (previous.plan && previous.plan.day !== studyDay(previous.profile.zone))
        ) {
          await refreshProgress()
          if (!mounted.current || previous !== current.current || pending.current) return
          accept(snapshot)
          setGeneration((x) => x + 1)
        }
        refreshSkills()
      } catch {
        /* A foreground refresh must not discard work. */
      }
    }
    window.addEventListener('focus', refresh)
    const timer = setInterval(refresh, 60000)
    return () => {
      window.removeEventListener('focus', refresh)
      clearInterval(timer)
    }
  }, [conflict, offer, content])
  async function flush() {
    if (writing.current || conflict || !pending.current) return false
    writing.current = true
    setBusy(true)
    setProblem('')
    try {
      while (pending.current && mounted.current && owner === getToken()) {
        const snapshot = pending.current
        if (isAuthed) revision.current = (await api.saveJourney(revision.current, snapshot)).revision
        else localStorage.setItem(guestKey, JSON.stringify(snapshot))
        if (snapshot === pending.current) pending.current = null
      }
      return !pending.current
    } catch (e) {
      if (e.status === 409) {
        if (JSON.stringify(e.data.state) === JSON.stringify(pending.current)) {
          pending.current = null
          revision.current = e.data.revision
        } else {
          setConflict({ local: pending.current })
          pending.current = null
          accept(e.data)
          setGeneration((x) => x + 1)
        }
      } else setProblem(e.message)
    } finally {
      writing.current = false
      setBusy(false)
    }
  }
  function update(change) {
    if (!mounted.current || owner !== getToken() || conflict) return
    const next = change(current.current)
    if (next === current.current || JSON.stringify(next) === JSON.stringify(current.current))
      return !pending.current
    pending.current = current.current = next
    render(next)
    return flush()
  }
  function save(a, fields, finished) {
    return update((prev) => {
      const old = prev.positions[a.key]
      const position = { ...old, topic: a.topic, id: a.id, ...fields }
      if (finished !== undefined) position.finished = finished
      const plan =
        finished && prev.plan
          ? { ...prev.plan, steps: prev.plan.steps.map((s) => (s.key === a.key ? { ...s, done: true } : s)) }
          : prev.plan
      return { ...prev, last: a.key, positions: { ...prev.positions, [a.key]: position }, plan }
    })
  }
  async function transfer() {
    setBusy(true)
    try {
      if (guestCount) await importGuest()
      if (guest) {
        const positions = Object.fromEntries(
          Object.entries(guest.positions).map(([key, p]) => [key, { ...p, attempt: null }]),
        )
        update((prev) =>
          normalize(
            {
              ...prev,
              positions: { ...positions, ...prev.positions },
              last: prev.last || guest.last,
              plan: prev.plan || guest.plan,
              profile: prev.profile.status === 'new' ? guest.profile : prev.profile,
            },
            content,
          ),
        )
      }
      setOffer(false)
      if (!guest || (!writing.current && !pending.current)) {
        localStorage.removeItem(guestKey)
        localStorage.removeItem(KEY)
      } else clearAfterTransfer.current = true
    } catch (e) {
      setProblem(e.message)
    } finally {
      if (!writing.current) setBusy(false)
    }
  }
  const clearAfterTransfer = useRef(false)
  useEffect(() => {
    if (clearAfterTransfer.current && !busy && !problem && !pending.current && !conflict) {
      localStorage.removeItem(guestKey)
      localStorage.removeItem(KEY)
      clearAfterTransfer.current = false
    }
  }, [busy, problem, conflict])
  if (ready === 'error' || (!data && problem))
    return (
      <div className="boot-msg" role="alert">
        Unable to load progress. <button onClick={() => location.reload()}>Retry</button>{' '}
        <button onClick={logout}>Sign out</button>
      </div>
    )
  if (!data || !ready) return <div className="boot-msg" role="status">Loading your plan…</div>
  return (
    <Context.Provider value={{ ...data, save, update, skills, refreshSkills, busy, problem, conflict }}>
      {offer ? (
        <main className="import-box">
          <h1>Bring your practice with you?</h1>
          <p>
            This browser has {guestCount} completed items and {Object.keys(guest?.positions || {}).length}{' '}
            activity positions. Import your guest plan and preferences where the account has none. Verified
            skills stay separate.
          </p>
          <button className="btn btn-primary" disabled={busy} onClick={transfer}>
            Import guest progress
          </button>{' '}
          <button
            className="btn"
            disabled={busy}
            onClick={() => {
              sessionStorage.setItem('daa-declined-' + owner.slice(-12), '1')
              setOffer(false)
            }}
          >
            Keep separate
          </button>
          {problem && <p role="alert">{problem}</p>}
        </main>
      ) : (
        <div key={generation}>
          {problem && (
            <div role="alert" className="notice">
              Changes pending. {problem} <button onClick={flush}>Retry save</button>
            </div>
          )}
          {conflict && (
            <div className="notice" role="alert">
              Another device saved a newer plan. Your unsent changes are available below.
              <details>
                <summary>Review unsent work</summary>
                <pre>{JSON.stringify(conflict.local, null, 2)}</pre>
              </details>
              <button
                onClick={() => {
                  clearAfterTransfer.current = false
                  setConflict(null)
                }}
              >
                Use latest saved version
              </button>
            </div>
          )}
          <div inert={conflict ? '' : undefined}>{children}</div>
        </div>
      )}
    </Context.Provider>
  )
}
