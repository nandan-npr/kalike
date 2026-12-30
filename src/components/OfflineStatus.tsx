import { useCallback, useEffect, useRef, useState } from 'react'
import { Cloud, CloudOff, RefreshCw } from 'lucide-react'
import { OFFLINE_CHANGE_EVENT, getQueuedOfflineWorkCount } from '../lib/offline'
import { syncQueuedOfflineWork } from '../lib/progress'

export default function OfflineStatus({ userId }: { userId: string }) {
  const [online, setOnline] = useState(() => navigator.onLine)
  const [pending, setPending] = useState(0)
  const [syncing, setSyncing] = useState(false)
  const syncingRef = useRef(false)

  const refreshPending = useCallback(async () => {
    const count = await getQueuedOfflineWorkCount(userId).catch(() => 0)
    setPending(count)
  }, [userId])

  const sync = useCallback(async () => {
    if (!navigator.onLine || syncingRef.current) return
    syncingRef.current = true
    setSyncing(true)
    try {
      await syncQueuedOfflineWork(userId)
      window.dispatchEvent(new Event('focus'))
    } finally {
      syncingRef.current = false
      setSyncing(false)
      setOnline(navigator.onLine)
      await refreshPending()
    }
  }, [refreshPending, userId])

  useEffect(() => {
    const handleOnline = () => { setOnline(true); void sync() }
    const handleOffline = () => { setOnline(false) }
    const handleChange = () => { void refreshPending() }
    void getQueuedOfflineWorkCount(userId).then(setPending).catch(() => setPending(0))
    if (navigator.onLine) void Promise.resolve().then(sync)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    window.addEventListener(OFFLINE_CHANGE_EVENT, handleChange)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener(OFFLINE_CHANGE_EVENT, handleChange)
    }
  }, [refreshPending, sync, userId])

  return (
    <div className={'offline-status ' + (online ? 'is-online' : 'is-offline')} role="status" aria-live="polite">
      {online ? <Cloud size={15} aria-hidden="true" /> : <CloudOff size={15} aria-hidden="true" />}
      <span>{online ? 'Online' : 'Offline'}</span>
      {pending > 0 && (
        <>
          <span className="offline-pending-count">{pending} {pending === 1 ? 'change' : 'changes'} {online ? 'waiting' : 'saved'}</span>
          {online && (
            <button type="button" className="offline-sync-button" onClick={() => void sync()} disabled={syncing}>
              <RefreshCw size={13} className={syncing ? 'offline-spin' : ''} />
              {syncing ? 'Syncing' : 'Sync'}
            </button>
          )}
        </>
      )}
    </div>
  )
}
