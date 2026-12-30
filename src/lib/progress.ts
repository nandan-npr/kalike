import { create } from 'zustand'
import { invalidateApiQueryCache } from './useApiQuery'
import { api, ApiError } from './api'
import {
  getQueuedProgress,
  getQueuedStudySessions,
  getOfflineStudyTarget,
  getQueuedOfflineWorkCount,
  markOfflineStudyTargetSynced,
  removeQueuedStudySession,
  removeQueuedProgress,
  saveQueuedProgress,
  type OfflineProgressRecord,
} from './offline'

export type ProgressStatus = 'locked' | 'available' | 'in-progress' | 'completed'
export const progressOptions: { value: ProgressStatus; label: string }[] = [
  { value: 'locked', label: 'Locked' },
  { value: 'available', label: 'Available' },
  { value: 'in-progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
]

type ProgressRecord = { topicId: string; status: ProgressStatus; updatedAt: string | null }
type ProgressStore = {
  status: Record<string, ProgressStatus>
  setStatus: (topicId: string, status: ProgressStatus, roadmapSlug: string, userId: string) => Promise<void>
  hydrate: (records: OfflineProgressRecord[] | ProgressRecord[]) => void
  clear: () => void
}

export const useProgressStore = create<ProgressStore>((set, get) => ({
  status: {},
  setStatus: async (topicId, status, roadmapSlug, userId) => {
    if (!userId) throw new Error('Sign in to save your learning progress.')
    const previous = get().status[topicId]
    const record: OfflineProgressRecord = {
      id: userId + ':' + topicId,
      userId,
      topicId,
      roadmapSlug,
      status,
      updatedAt: new Date().toISOString(),
    }

    set((state) => ({ status: { ...state.status, [topicId]: status } }))
    await saveQueuedProgress(record)

    try {
      const query = roadmapSlug ? '?roadmap=' + encodeURIComponent(roadmapSlug) : ''
      await api('/progress/topics/' + encodeURIComponent(topicId) + query, { method: 'PUT', body: { status } })
      await removeQueuedProgress(userId, topicId)
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) return
      await removeQueuedProgress(userId, topicId).catch(() => undefined)
      set((state) => {
        const next = { ...state.status }
        if (previous) next[topicId] = previous
        else delete next[topicId]
        return { status: next }
      })
      throw error
    }
  },
  hydrate: (records) => set({
    status: Object.fromEntries(records.map((record) => [record.topicId, record.status])),
  }),
  clear: () => set({ status: {} }),
}))

const activeSyncs = new Map<string, Promise<number>>()

export async function syncQueuedProgress(userId: string): Promise<number> {
  if (!userId || !navigator.onLine) return 0
  const existing = activeSyncs.get(userId)
  if (existing) return existing

  const task = (async () => {
    const pending = await getQueuedProgress(userId)
    for (const record of pending) {
      if (!navigator.onLine) break
      const query = record.roadmapSlug ? '?roadmap=' + encodeURIComponent(record.roadmapSlug) : ''
      try {
        await api('/progress/topics/' + encodeURIComponent(record.topicId) + query, {
          method: 'PUT',
          body: { status: record.status },
        })
        await removeQueuedProgress(userId, record.topicId)
      } catch {
        break
      }
    }
    return (await getQueuedProgress(userId)).length
  })().finally(() => { activeSyncs.delete(userId) })

  activeSyncs.set(userId, task)
  return task
}
 
const activeWorkSyncs = new Map<string, Promise<number>>()

export async function syncQueuedOfflineWork(userId: string): Promise<number> {
  if (!userId || !navigator.onLine) return 0
  const existing = activeWorkSyncs.get(userId)
  if (existing) return existing

  const task = (async () => {
    await syncQueuedProgress(userId)
    const sessions = await getQueuedStudySessions(userId)
    for (const session of sessions) {
      if (!navigator.onLine) break
      try {
        await api('/study/sessions', {
          method: 'POST',
          headers: { 'Idempotency-Key': session.idempotencyKey },
          body: { durationSeconds: session.durationSeconds },
        })
        await removeQueuedStudySession(userId, session.idempotencyKey)
      } catch {
        break
      }
    }

    const target = await getOfflineStudyTarget(userId)
    if (target?.pending && navigator.onLine) {
      try {
        await api('/study/target', { method: 'PUT', body: { dailyTargetMinutes: target.minutes } })
        await markOfflineStudyTargetSynced(userId)
      } catch {
        // Keep the target marked pending so the next connection can retry it.
      }
    }
    const remaining = await getQueuedOfflineWorkCount(userId)
    invalidateApiQueryCache('student:'+userId+':')
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kalike:offline-sync-complete'))
      window.dispatchEvent(new Event('focus'))
    }
    return remaining
  })().finally(() => { activeWorkSyncs.delete(userId) })

  activeWorkSyncs.set(userId, task)
  return task
}
