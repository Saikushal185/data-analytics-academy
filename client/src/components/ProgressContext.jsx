import { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { api } from '../api.js'
import { useAuth } from './AuthContext.jsx'
import { useStats } from './StatsContext.jsx'
import { useToast } from './ToastContext.jsx'
import { recordActiveDay } from '../data/activity.js'

export const KEY = 'daa-guest-progress-v2'
const ProgressContext = createContext(null)

function loadLocal() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {}
  } catch {
    return {}
  }
}

export function ProgressProvider({ children }) {
  const { isAuthed } = useAuth()
  const { applyStats } = useStats()
  const { addToast } = useToast()
  const [done, setDone] = useState(() => isAuthed ? {} : loadLocal())
  const [ready,setReady]=useState(!isAuthed)
  const syncedFor = useRef(null)

  // Apply XP/badge feedback from a progress-mutation response.
  const handleResp = useCallback(
    (resp) => {
      if (!resp) return
      applyStats(resp.stats)
      if (resp.xpAwarded) addToast({ kind: 'xp', title: `+${resp.xpAwarded} XP` })
      for (const b of resp.newBadges || [])
        addToast({ kind: 'badge', title: 'Badge unlocked', body: b.name, duration: 6000 })
    },
    [applyStats, addToast]
  )

  // Persist to localStorage as a cache/offline fallback.
  useEffect(() => {
    if (!isAuthed) localStorage.setItem(KEY, JSON.stringify(done))
  }, [done])

  // Guest data is transferred only after an explicit choice.
  useEffect(() => {
    if (!isAuthed) {
      syncedFor.current = null
      return
    }
    if (syncedFor.current === 'authed') return
    syncedFor.current = 'authed'
    api
      .getProgress()
      .then((resp) => {
        setDone(Object.fromEntries(resp.items.map((id) => [id, true])))
        applyStats(resp.stats)
        setReady(true)
      })
      .catch(() => setReady('error'))
  }, [isAuthed, applyStats])

  const refreshProgress = useCallback(async () => {
    if (!isAuthed) return
    const resp=await api.getProgress()
    setDone(Object.fromEntries(resp.items.map(id=>[id,true])))
  }, [isAuthed])

  const importGuest = async () => {
    const resp = await api.mergeProgress(Object.keys(loadLocal()))
    setDone(Object.fromEntries(resp.items.map(id=>[id,true])))
    applyStats(resp.stats)
  }

  const complete = useCallback(
    async (id) => {
      try {
        if (isAuthed) handleResp(await api.addProgress(id))
        setDone((d) => (d[id] ? d : { ...d, [id]: true }))
        recordActiveDay()
        return true
      } catch {
        addToast({title:'Course credit could not be saved. Try again.'})
        return false
      }
    },
    [isAuthed, handleResp, addToast]
  )

  const toggle = useCallback(
    (id) => {
      let wasDone
      setDone((d) => {
        const next = { ...d }
        wasDone = !!next[id]
        if (wasDone) delete next[id]
        else next[id] = true
        return next
      })
      if (!wasDone) recordActiveDay()
      if (isAuthed) {
        const call = wasDone ? api.removeProgress(id) : api.addProgress(id)
        call.then(handleResp).catch(() => {})
      }
    },
    [isAuthed, handleResp]
  )

  const reset = useCallback(async () => {
    try {
      if (isAuthed) for (const id of Object.keys(done)) handleResp(await api.removeProgress(id))
      setDone({})
      return true
    } catch {
      addToast({title:'Progress reset interrupted. Refresh and retry.'})
      return false
    }
  }, [isAuthed,done,handleResp,addToast])

  const isDone = useCallback((id) => !!done[id], [done])

  return (
    <ProgressContext.Provider value={{ done, isDone, complete, toggle, reset, ready, importGuest, refreshProgress }}>
      {children}
    </ProgressContext.Provider>
  )
}

export function useProgress() {
  const ctx = useContext(ProgressContext)
  if (!ctx) throw new Error('useProgress must be used within ProgressProvider')
  return ctx
}
