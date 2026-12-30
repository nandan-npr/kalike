import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, Clock3, Pause, Play, RotateCcw, Target, Timer } from 'lucide-react'
import { BackendNotice, PageTitle } from '../components/Common'
import { apiRequest, ApiError } from '../lib/api'
import { getOfflineStudyOverview, getOfflineStudyTarget, getQueuedStudySessions, saveOfflineStudyOverview, saveOfflineStudyTarget, saveQueuedStudySession } from '../lib/offline'
import { useApiQuery } from '../lib/useApiQuery'
import { useAuth } from '../lib/authContext'

type StudyOverview = {
  dailyTargetMinutes: number
  todaySeconds: number
  todayMinutes: number
  todaySessions: { durationSeconds: number; completedAt: string }[]
}

type SavedTimer = {
  durationSeconds: number
  elapsedSeconds: number
  runningSince: number | null
  idempotencyKey?: string
  userId: string
  completedDurationSeconds?: number
}

const timerStorageKey = (userId: string) => 'kalike.study-planner.active-session:' + userId
const sessionChoices = [15, 25, 45]
const goalChoices = [15, 30, 45, 60, 90, 120]

function restoreTimer(userId: string) {
  if (!userId) return null
  try {
    const raw = window.localStorage.getItem(timerStorageKey(userId)) ?? window.sessionStorage.getItem(timerStorageKey(userId))
    if (!raw) return null
    const saved = JSON.parse(raw) as SavedTimer
    if (saved.userId !== userId || !Number.isInteger(saved.durationSeconds) || saved.durationSeconds < 60 ||
      !Number.isFinite(saved.elapsedSeconds) || saved.elapsedSeconds < 0) return null
    const pendingDuration=saved.completedDurationSeconds
    const elapsedSeconds = saved.elapsedSeconds + (saved.runningSince ? Math.floor((Date.now() - saved.runningSince) / 1000) : 0)
    const remainingSeconds = pendingDuration ? 0 : Math.max(0, saved.durationSeconds - elapsedSeconds)
    return {
      pendingSessionDuration: typeof pendingDuration==='number'&&Number.isInteger(pendingDuration)&&pendingDuration>=60?pendingDuration:0,
      selectedMinutes: Math.max(1, Math.round(saved.durationSeconds / 60)),
      idempotencyKey: saved.idempotencyKey || createSessionKey(),
      elapsedSeconds: Math.min(saved.durationSeconds, elapsedSeconds),
      remainingSeconds,
      runningSince: remainingSeconds > 0 ? saved.runningSince : null,
      isRunning: Boolean(saved.runningSince && remainingSeconds > 0),
    }
  } catch {
    return null
  }
}

function createSessionKey() {
  return window.crypto?.randomUUID?.() ?? `kalike-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function clearTimerSnapshot(userId: string) {
  if (!userId) return
  window.localStorage.removeItem(timerStorageKey(userId))
  window.sessionStorage.removeItem(timerStorageKey(userId))
}

function writeTimerSnapshot(userId: string, durationSeconds: number, elapsedSeconds: number, runningSince: number | null, idempotencyKey: string, completedDurationSeconds?: number) {
  if (!userId) return
  try {
    window.localStorage.setItem(timerStorageKey(userId), JSON.stringify({ userId, durationSeconds, elapsedSeconds, runningSince, idempotencyKey, completedDurationSeconds } satisfies SavedTimer))
  } catch {
    // The timer still works when browser storage is unavailable.
  }
}

function formatClock(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0')
  const remainder = (seconds % 60).toString().padStart(2, '0')
  return minutes + ':' + remainder
}

function formatMinutes(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return minutes + ' min'
  const hours = Math.floor(minutes / 60)
  const remaining = minutes % 60
  return remaining ? hours + ' hr ' + remaining + ' min' : hours + ' hr'
}

function formatSessionTime(value: string) {
  return new Date(value).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
}

export default function StudyPlannerPage() {
  const {user}=useAuth()
  const [initialTimer] = useState(() => restoreTimer(user?.id ?? ''))
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [targetSaving, setTargetSaving] = useState(false)
  const [selectedMinutes, setSelectedMinutes] = useState(initialTimer?.selectedMinutes ?? 25)
  const [remainingSeconds, setRemainingSeconds] = useState(initialTimer?.remainingSeconds ?? 25 * 60)
  const [isActive, setIsActive] = useState(Boolean(initialTimer))
  const [isRunning, setIsRunning] = useState(Boolean(initialTimer?.isRunning))
  const startedAtRef = useRef(initialTimer?.runningSince ?? 0)
  const elapsedBeforeRef = useRef(initialTimer?.elapsedSeconds ?? 0)
  const savedSessionRef = useRef(false)
  const sessionKeyRef = useRef(initialTimer?.idempotencyKey ?? '')
  const [pendingSessionDuration, setPendingSessionDuration] = useState(initialTimer?.pendingSessionDuration ?? 0)
  const overviewQuery=useApiQuery<StudyOverview>(
    'student:'+user?.id+':study-overview',
    async()=>{
      try{
        const data=(await apiRequest<StudyOverview>('/study/overview')).data
        if(user?.id){
          await saveOfflineStudyOverview(user.id,data)
          await saveOfflineStudyTarget(user.id,data.dailyTargetMinutes,false)
        }
        return data
      }catch(error){
        if(error instanceof ApiError&&error.status===0&&user?.id){
          const cached=await getOfflineStudyOverview(user.id) as StudyOverview|null
          const target=await getOfflineStudyTarget(user.id)
          const pending=await getQueuedStudySessions(user.id)
          if(cached||target||pending.length){
            const base=cached??{dailyTargetMinutes:target?.minutes??60,todaySeconds:0,todayMinutes:0,todaySessions:[]}
            const todayKey=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date())
            const todaysPending=pending.filter((session)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date(session.completedAt))===todayKey)
            const pendingSeconds=todaysPending.reduce((total,session)=>total+session.durationSeconds,0)
            return {
              ...base,
              dailyTargetMinutes:target?.minutes??base.dailyTargetMinutes,
              todaySeconds:base.todaySeconds+pendingSeconds,
              todayMinutes:Math.floor((base.todaySeconds+pendingSeconds)/60),
              todaySessions:[...todaysPending.map(({durationSeconds,completedAt})=>({durationSeconds,completedAt})),...base.todaySessions].sort((a,b)=>Date.parse(b.completedAt)-Date.parse(a.completedAt)),
            }
          }
        }
        throw error
      }
    },
    {enabled:Boolean(user?.id),staleTimeMs:15_000},
  )
  const { refetch: refetchOverview, setData: setOverviewData } = overviewQuery
  const overview=overviewQuery.data??null
  const loading=overviewQuery.isLoading
  const error=actionError||overviewQuery.error?.message||''

  useEffect(() => {
    if (!isRunning) return
    const tick = () => {
      const elapsed = elapsedBeforeRef.current + Math.floor((Date.now() - startedAtRef.current) / 1000)
      const remaining = Math.max(0, selectedMinutes * 60 - elapsed)
      setRemainingSeconds(remaining)
      if (remaining === 0) setIsRunning(false)
    }
    tick()
    const interval = window.setInterval(tick, 1000)
    return () => window.clearInterval(interval)
  }, [isRunning, selectedMinutes])

  const recordSession = useCallback(async (durationSeconds: number, idempotencyKey: string) => {
    setIsActive(false)
    const saveForLater = async () => {
      if (!user?.id) throw new Error('Your session is not linked to a signed-in student.')
      const completedAt = new Date().toISOString()
      await saveQueuedStudySession(user.id, idempotencyKey, durationSeconds, completedAt)
      clearTimerSnapshot(user?.id ?? '')
      sessionKeyRef.current = ''
      setPendingSessionDuration(0)
      setActionError('')
      setNotice('Your focus session is saved on this device. It will sync when internet returns.')
      setOverviewData((current) => {
        const base = current ?? { dailyTargetMinutes: 60, todaySeconds: 0, todayMinutes: 0, todaySessions: [] }
        const todaySeconds = base.todaySeconds + durationSeconds
        return {
          ...base,
          todaySeconds,
          todayMinutes: Math.floor(todaySeconds / 60),
          todaySessions: [{ durationSeconds, completedAt }, ...base.todaySessions],
        }
      })
    }

    if (!navigator.onLine) {
      try {
        await saveForLater()
        return true
      } catch (failure) {
        setPendingSessionDuration(durationSeconds)
        setActionError(failure instanceof Error ? failure.message : 'Your session could not be saved on this device.')
        return false
      }
    }

    try {
      await apiRequest('/study/sessions', { method: 'POST', headers: { 'Idempotency-Key': idempotencyKey }, body: { durationSeconds } })
      clearTimerSnapshot(user?.id ?? '')
      sessionKeyRef.current = ''
      setPendingSessionDuration(0)
      setActionError('')
      setNotice('Well done. Your focus time has been added to today.')
      void refetchOverview().catch(()=>undefined)
      return true
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 0) {
        try {
          await saveForLater()
          return true
        } catch (storageFailure) {
          setPendingSessionDuration(durationSeconds)
          setActionError(storageFailure instanceof Error ? storageFailure.message : 'Your session could not be saved on this device.')
          return false
        }
      }
      setPendingSessionDuration(durationSeconds)
      writeTimerSnapshot(user?.id ?? '', selectedMinutes * 60, elapsedBeforeRef.current, null, idempotencyKey, durationSeconds)
      setActionError(failure instanceof Error ? failure.message : 'Your session could not be saved.')
      return false
    }
  }, [refetchOverview, setOverviewData, selectedMinutes, user?.id])

  useEffect(() => {
    if (!isActive || isRunning || (remainingSeconds > 0 && pendingSessionDuration <= 0) || savedSessionRef.current) return
    savedSessionRef.current = true
    const idempotencyKey = sessionKeyRef.current || createSessionKey()
    sessionKeyRef.current = idempotencyKey
    const durationSeconds = pendingSessionDuration || selectedMinutes * 60
    void recordSession(durationSeconds, idempotencyKey)
  }, [isActive, isRunning, remainingSeconds, selectedMinutes, pendingSessionDuration, recordSession])

  const startOrResume = () => {
    if (!isActive) {
      elapsedBeforeRef.current = 0
      savedSessionRef.current = false
      setRemainingSeconds(selectedMinutes * 60)
      setPendingSessionDuration(0)
      sessionKeyRef.current = createSessionKey()
      setIsActive(true)
    }
    startedAtRef.current = Date.now()
    setIsRunning(true)
    setNotice('')
    setActionError('')
    writeTimerSnapshot(user?.id ?? '', selectedMinutes * 60, elapsedBeforeRef.current, startedAtRef.current, sessionKeyRef.current)
  }

  const pause = () => {
    const elapsed = elapsedBeforeRef.current + Math.floor((Date.now() - startedAtRef.current) / 1000)
    elapsedBeforeRef.current = Math.min(selectedMinutes * 60, elapsed)
    setRemainingSeconds(Math.max(0, selectedMinutes * 60 - elapsedBeforeRef.current))
    setIsRunning(false)
    writeTimerSnapshot(user?.id ?? '', selectedMinutes * 60, elapsedBeforeRef.current, null, sessionKeyRef.current)
  }

  const finishEarly = () => {
    const elapsed = Math.min(selectedMinutes * 60, elapsedBeforeRef.current + (isRunning ? Math.floor((Date.now() - startedAtRef.current) / 1000) : 0))
    setIsRunning(false)
    setIsActive(false)
    if (elapsed >= 60 && !savedSessionRef.current) {
      savedSessionRef.current = true
      const idempotencyKey = sessionKeyRef.current || createSessionKey()
      sessionKeyRef.current = idempotencyKey
      writeTimerSnapshot(user?.id ?? '', selectedMinutes * 60, elapsed, null, idempotencyKey, elapsed)
      setPendingSessionDuration(elapsed)
      void recordSession(elapsed, idempotencyKey)
    } else {
      clearTimerSnapshot(user?.id ?? '')
      sessionKeyRef.current = ''
      setNotice('A session is recorded after at least one focused minute.')
    }
  }

  const reset = () => {
    setIsRunning(false)
    setIsActive(false)
    elapsedBeforeRef.current = 0
    savedSessionRef.current = false
    setRemainingSeconds(selectedMinutes * 60)
    clearTimerSnapshot(user?.id ?? '')
    sessionKeyRef.current = ''
    setPendingSessionDuration(0)
    setNotice('')
  }

  const chooseSession = (minutes: number) => {
    if (isActive) return
    setSelectedMinutes(minutes)
    setRemainingSeconds(minutes * 60)
    setNotice('')
  }

  const saveTarget = async (minutes: number) => {
    if (!user?.id) return
    setTargetSaving(true)
    setActionError('')
    try {
      if (!navigator.onLine) {
        await saveOfflineStudyTarget(user.id, minutes, true)
        setOverviewData((current) => current ? { ...current, dailyTargetMinutes: minutes } : current)
        setNotice('Your daily goal is saved on this device and will sync when internet returns.')
        return
      }
      await apiRequest('/study/target', { method: 'PUT', body: { dailyTargetMinutes: minutes } })
      await saveOfflineStudyTarget(user.id, minutes, false)
      setOverviewData((current) => current ? { ...current, dailyTargetMinutes: minutes } : current)
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 0) {
        await saveOfflineStudyTarget(user.id, minutes, true)
        setOverviewData((current) => current ? { ...current, dailyTargetMinutes: minutes } : current)
        setNotice('Your daily goal is saved on this device and will sync when internet returns.')
      } else {
        setActionError(failure instanceof Error ? failure.message : 'Your daily goal could not be saved.')
      }
    } finally {
      setTargetSaving(false)
    }
  }

  const todaySeconds = overview?.todaySeconds ?? 0
  const dailyTarget = overview?.dailyTargetMinutes ?? 60
  const goalPercent = Math.min(100, Math.round(todaySeconds / (dailyTarget * 60) * 100))

  return <div className="study-planner-page">
    <div className="study-planner-back"><Link to="/app/my-learning"><ArrowLeft size={15}/> My Learning</Link></div>
    <PageTitle eyebrow="YOUR DAILY ROUTINE" title="Make a little time for learning." description="Choose a focus block, put distractions aside and build a steady routine — one session at a time." />
    {error && <BackendNotice>{error}</BackendNotice>}
    <div className="study-planner-grid">
      <section className="study-timer-card" aria-label="Focus timer">
        <div className="study-card-kicker"><Timer size={16}/> FOCUS SESSION</div>
        <div className="study-timer-face" role="timer" aria-live="off">{formatClock(remainingSeconds)}</div>
        <p className="study-timer-caption">{isRunning ? 'You are doing great. Stay with this one thing.' : isActive ? 'Paused. Take a breath, then continue.' : remainingSeconds === 0 ? 'Session complete. Nice work!' : 'A quiet block of time, just for you.'}</p>
        <div className="study-session-presets" aria-label="Choose focus duration">
          {sessionChoices.map((minutes) => <button type="button" className={selectedMinutes === minutes ? 'selected' : ''} disabled={isActive || pendingSessionDuration > 0} key={minutes} onClick={() => chooseSession(minutes)}>{minutes} min</button>)}
        </div>
        <div className="study-timer-actions">
          <button type="button" className="button button-primary study-main-action" onClick={isRunning ? pause : startOrResume} disabled={loading || pendingSessionDuration > 0}>
            {isRunning ? <><Pause size={17}/> Pause</> : <><Play size={17}/> {pendingSessionDuration > 0 ? 'Session pending' : isActive ? 'Resume focus' : remainingSeconds === 0 ? 'Start again' : 'Start focus'}</>}
          </button>
          {pendingSessionDuration > 0 ? <button type="button" className="study-secondary-action" onClick={() => { const key = sessionKeyRef.current || createSessionKey(); sessionKeyRef.current = key; void recordSession(pendingSessionDuration, key) }}>Retry saving session</button> : isActive ? <button type="button" className="study-secondary-action" onClick={finishEarly}>Finish session</button> : remainingSeconds === 0 ? <button type="button" className="study-secondary-action" onClick={reset}><RotateCcw size={14}/> Reset</button> : null}
        </div>
        {notice && <p className="study-feedback study-feedback-success"><CheckCircle2 size={15}/> {notice}</p>}
        {!notice && <p className="study-timer-footnote">You can pause or finish a session at any time.</p>}
      </section>

      <aside className="study-goal-card">
        <div className="study-goal-heading"><span className="study-goal-icon"><Target size={18}/></span><div><span className="study-card-kicker">AIM FOR TODAY</span><h2>Daily study goal</h2></div></div>
        <label className="study-target-field">Your daily target
          <select value={dailyTarget} disabled={targetSaving || loading} onChange={(event) => void saveTarget(Number(event.target.value))}>
            {goalChoices.map((minutes) => <option value={minutes} key={minutes}>{minutes} minutes</option>)}
          </select>
        </label>
        <div className="study-goal-progress-copy"><strong>{formatMinutes(todaySeconds)}</strong><span>of {dailyTarget} min</span></div>
        <div className="study-goal-track" role="progressbar" aria-label="Today's study goal" aria-valuemin={0} aria-valuemax={dailyTarget} aria-valuenow={Math.min(dailyTarget, Math.floor(todaySeconds / 60))}><span style={{ width: goalPercent + '%' }}/></div>
        <p className="study-goal-encouragement">{goalPercent >= 100 ? 'You reached your goal. That is something to feel good about.' : todaySeconds > 0 ? 'You are making progress. Keep it comfortable and consistent.' : 'Start with one focus session. You do not have to do everything today.'}</p>
        <div className="study-today-summary"><div><strong>{overview?.todaySessions.length ?? 0}</strong><span>Sessions today</span></div><div><strong>{Math.round(todaySeconds / 60)}</strong><span>Minutes focused</span></div></div>
        <div className="study-today-sessions">
          <div className="study-today-sessions-heading"><b>Today's sessions</b><span>{overview?.todaySessions.length ?? 0}</span></div>
          {overview?.todaySessions.length ? overview.todaySessions.slice(0, 4).map((session, index) => <div className="study-session-row" key={session.completedAt + '-' + index}><span><CheckCircle2 size={14}/></span><div><b>{formatMinutes(session.durationSeconds)} focused</b><small>{formatSessionTime(session.completedAt)}</small></div></div>) : <p className="study-no-sessions">Your completed focus sessions will appear here.</p>}
        </div>
      </aside>
    </div>
    <p className="study-planner-note"><Clock3 size={14}/> Only time from a recorded focus session is added to your study total. Roadmap progress stays separate.</p>
  </div>
}
