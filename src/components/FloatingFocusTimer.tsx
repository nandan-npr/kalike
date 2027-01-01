import { useEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { X } from 'lucide-react'
import { useLocation } from 'react-router-dom'

type SavedFocusTimer = {
  durationSeconds: number
  elapsedSeconds: number
  runningSince: number | null
  idempotencyKey?: string
  remainingSeconds?: number
  updatedAt?: number
}

type TimerSnapshot = SavedFocusTimer & {
  remainingSeconds: number
  sessionId: string
}

type DragState = { pointerId: number; startX: number; startY: number; left: number; top: number }

const timerStorageKey = 'kalike.study-planner.active-session'

function readTimerSnapshot(): TimerSnapshot | null {
  try {
    const raw = window.sessionStorage.getItem(timerStorageKey)
    if (!raw) return null
    const saved = JSON.parse(raw) as SavedFocusTimer
    if (!Number.isFinite(saved.durationSeconds) || saved.durationSeconds < 60 ||
      !Number.isFinite(saved.elapsedSeconds) || saved.elapsedSeconds < 0) return null
    const now = Date.now()
    const elapsed = saved.elapsedSeconds + (saved.runningSince ? Math.floor((now - saved.runningSince) / 1000) : 0)
    const remainingSeconds = Number.isFinite(saved.remainingSeconds) && Number.isFinite(saved.updatedAt)
      ? Math.max(0, (saved.remainingSeconds as number) - (saved.runningSince ? Math.floor((now - (saved.updatedAt as number)) / 1000) : 0))
      : Math.max(0, saved.durationSeconds - elapsed)
    return {
      ...saved,
      remainingSeconds,
      sessionId: saved.idempotencyKey || String(saved.durationSeconds),
    }
  } catch {
    return null
  }
}

function formatRemaining(seconds: number) {
  const safe = Math.max(0, seconds)
  const hours = Math.floor(safe / 3600)
  const minutes = Math.floor((safe % 3600) / 60)
  const remainder = safe % 60
  return hours > 0
    ? [hours, minutes, remainder].map((part) => String(part).padStart(2, '0')).join(':')
    : [minutes, remainder].map((part) => String(part).padStart(2, '0')).join(':')
}

export default function FloatingFocusTimer({ visible }: { visible: boolean }) {
  const location = useLocation()
  const [snapshot, setSnapshot] = useState<TimerSnapshot | null>(null)
  const [dismissedSession, setDismissedSession] = useState('')
  const [position, setPosition] = useState(() => ({
    left: typeof window === 'undefined' ? 20 : Math.max(12, window.innerWidth - 190),
    top: 92,
  }))
  const dragRef = useRef<DragState | null>(null)

  useEffect(() => {
    if (location.pathname === '/app/study-planner') setDismissedSession('')
  }, [location.pathname])

  useEffect(() => {
    const refresh = () => setSnapshot(readTimerSnapshot())
    refresh()
    const interval = window.setInterval(refresh, 500)
    window.addEventListener('focus', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button')) return
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      left: position.left,
      top: position.top,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const width = event.currentTarget.offsetWidth
    const height = event.currentTarget.offsetHeight
    setPosition({
      left: Math.max(8, Math.min(window.innerWidth - width - 8, drag.left + event.clientX - drag.startX)),
      top: Math.max(8, Math.min(window.innerHeight - height - 8, drag.top + event.clientY - drag.startY)),
    })
  }

  const stopDragging = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) dragRef.current = null
  }

  if (!visible || !snapshot || snapshot.remainingSeconds <= 0 || dismissedSession === snapshot.sessionId) return null

  return <div
    className="floating-focus-timer"
    role="status"
    aria-live="off"
    aria-label={`Focus session: ${formatRemaining(snapshot.remainingSeconds)} remaining`}
    style={{ left: position.left, top: position.top }}
    onPointerDown={onPointerDown}
    onPointerMove={onPointerMove}
    onPointerUp={stopDragging}
    onPointerCancel={stopDragging}
  >
    <span className="floating-focus-timer-grip" aria-hidden="true">⠿</span>
    <span className="floating-focus-timer-time" aria-live="off">{formatRemaining(snapshot.remainingSeconds)}</span>
    <button
      type="button"
      className="floating-focus-timer-close"
      aria-label="Close floating focus timer"
      title="Hide timer; it will reappear when you return to Study Planner"
      onClick={() => setDismissedSession(snapshot.sessionId)}
    ><X size={15} strokeWidth={2.8}/></button>
  </div>
}
