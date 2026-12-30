import type { AuthUser } from './authContext'
import type { ProgressStatus } from './progress'

export const OFFLINE_CHANGE_EVENT = 'kalike:offline-change'

export type OfflineProgressRecord = {
  id: string
  userId: string
  topicId: string
  roadmapSlug: string
  status: ProgressStatus
  updatedAt: string
}

export type QueuedProgressRecord = OfflineProgressRecord

type OfflineRoadmapSummary = {
  slug: string
  title: string
  description: string
  category: string
  kind: 'career' | 'skill'
  topicCount: number
}

type StoredCatalog = {
  id: string
  userId: string
  kind: 'catalog'
  items: OfflineRoadmapSummary[]
  savedAt: number
}

type StoredRoadmap = {
  id: string
  userId: string
  kind: 'detail'
  slug: string
  detail: unknown
  progress: unknown
  savedAt: number
}

type StoredOfflineUser = {
  id: 'active'
  user: AuthUser
  savedAt: number
}

type StoredRoadmapPayload = {
  detail: unknown
  progress: {
    entries?: Array<{ topicId: string; status: ProgressStatus; updatedAt: string | null }>
    completed?: number
    total?: number
    percentage?: number
    isSaved?: boolean
  }
}

const DB_NAME = 'kalike-offline'
const DB_VERSION = 3
const PENDING_LOGOUT_KEY = 'kalike:pending-offline-logout:v1'

let databasePromise: Promise<IDBDatabase> | null = null

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('Offline storage is not available in this browser.'))
  if (databasePromise) return databasePromise

  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const database = request.result
      if (!database.objectStoreNames.contains('roadmaps')) database.createObjectStore('roadmaps', { keyPath: 'id' })
      if (!database.objectStoreNames.contains('progress')) database.createObjectStore('progress', { keyPath: 'id' })
      if (!database.objectStoreNames.contains('queue')) database.createObjectStore('queue', { keyPath: 'id' })
      if (!database.objectStoreNames.contains('profile')) database.createObjectStore('profile', { keyPath: 'id' })
      if (!database.objectStoreNames.contains('studySessions')) database.createObjectStore('studySessions', { keyPath: 'id' })
      if (!database.objectStoreNames.contains('studySettings')) database.createObjectStore('studySettings', { keyPath: 'id' })
      if (!database.objectStoreNames.contains('learningOverview')) database.createObjectStore('learningOverview', { keyPath: 'id' })
    }
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close()
      resolve(request.result)
    }
    request.onerror = () => {
      databasePromise = null
      reject(request.error ?? new Error('Could not open offline storage.'))
    }
    request.onblocked = () => {
      databasePromise = null
      reject(new Error('Offline storage is busy in another KALIKE tab. Close the other tab and retry.'))
    }
  })
  return databasePromise
}

function announceChange() {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(OFFLINE_CHANGE_EVENT))
}

async function readRecord<T>(storeName: 'roadmaps' | 'progress' | 'queue' | 'profile' | 'studySessions' | 'studySettings' | 'learningOverview', key: IDBValidKey): Promise<T | undefined> {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readonly')
    const request = transaction.objectStore(storeName).get(key)
    request.onsuccess = () => resolve(request.result as T | undefined)
    request.onerror = () => reject(request.error ?? new Error('Could not read offline storage.'))
    transaction.onerror = () => reject(transaction.error ?? new Error('Offline storage read failed.'))
  })
}

async function readAll<T>(storeName: 'roadmaps' | 'progress' | 'queue' | 'profile' | 'studySessions' | 'studySettings' | 'learningOverview'): Promise<T[]> {
  const database = await openDatabase()
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(storeName, 'readonly')
    const request = transaction.objectStore(storeName).getAll()
    request.onsuccess = () => resolve(request.result as T[])
    request.onerror = () => reject(request.error ?? new Error('Could not read offline storage.'))
    transaction.onerror = () => reject(transaction.error ?? new Error('Offline storage read failed.'))
  })
}

async function writeTransaction(
  storeNames: Array<'roadmaps' | 'progress' | 'queue' | 'profile' | 'studySessions' | 'studySettings' | 'learningOverview'>,
  write: (transaction: IDBTransaction) => void,
): Promise<void> {
  const database = await openDatabase()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(storeNames, 'readwrite')
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => reject(transaction.error ?? new Error('Offline storage write failed.'))
    transaction.onabort = () => reject(transaction.error ?? new Error('Offline storage write was cancelled.'))
    try {
      write(transaction)
    } catch (error) {
      transaction.abort()
      reject(error)
    }
  })
  announceChange()
}

export async function getOfflineUser(): Promise<AuthUser | null> {
  const record = await readRecord<StoredOfflineUser>('profile', 'active')
  return record?.user?.role === 'student' ? record.user : null
}

export async function saveOfflineUser(user: AuthUser): Promise<void> {
  if (user.role !== 'student') return
  const current = await getOfflineUser().catch(() => null)
  if (current && current.id !== user.id) await clearOfflineUserData(current.id)
  await writeTransaction(['profile'], (transaction) => {
    transaction.objectStore('profile').put({ id: 'active', user, savedAt: Date.now() } satisfies StoredOfflineUser)
  })
}

export function getPendingOfflineLogoutUserId(): string | null {
  try {
    return window.localStorage.getItem(PENDING_LOGOUT_KEY)
  } catch {
    return null
  }
}

export function setPendingOfflineLogoutUserId(userId: string): void {
  try {
    window.localStorage.setItem(PENDING_LOGOUT_KEY, userId)
  } catch {
    // The user is still signed out for this visit if localStorage is unavailable.
  }
}

export function clearPendingOfflineLogout(): void {
  try {
    window.localStorage.removeItem(PENDING_LOGOUT_KEY)
  } catch {
    // Ignore storage restrictions.
  }
}

export async function saveOfflineCatalog(userId: string, items: OfflineRoadmapSummary[]): Promise<void> {
  await writeTransaction(['roadmaps'], (transaction) => {
    const record: StoredCatalog = { id: userId + ':catalog', userId, kind: 'catalog', items, savedAt: Date.now() }
    transaction.objectStore('roadmaps').put(record)
  })
}

export async function getOfflineCatalog(userId: string): Promise<OfflineRoadmapSummary[] | null> {
  const record = await readRecord<StoredCatalog>('roadmaps', userId + ':catalog')
  return record?.items ?? null
}

export async function saveOfflineRoadmap(
  userId: string,
  slug: string,
  detail: unknown,
  progress: unknown,
): Promise<void> {
  const payload = (progress ?? {}) as StoredRoadmapPayload['progress']
  const currentRecords = await getOfflineProgress(userId)
  const currentByTopic = new Map(currentRecords.map((record) => [record.topicId, record]))
  const entries = Array.isArray(payload.entries) ? payload.entries : []

  await writeTransaction(['roadmaps', 'progress'], (transaction) => {
    const roadmap: StoredRoadmap = {
      id: userId + ':detail:' + slug,
      userId,
      kind: 'detail',
      slug,
      detail,
      progress: payload,
      savedAt: Date.now(),
    }
    transaction.objectStore('roadmaps').put(roadmap)

    for (const entry of entries) {
      const previous = currentByTopic.get(entry.topicId)
      const previousTime = previous ? Date.parse(previous.updatedAt) : 0
      const serverTime = entry.updatedAt ? Date.parse(entry.updatedAt) : 0
      if (previous && previousTime > serverTime) continue
      const record: OfflineProgressRecord = {
        id: userId + ':' + entry.topicId,
        userId,
        topicId: entry.topicId,
        roadmapSlug: slug,
        status: entry.status,
        updatedAt: entry.updatedAt ?? new Date().toISOString(),
      }
      transaction.objectStore('progress').put(record)
    }
  })
}

export async function getOfflineRoadmap(userId: string, slug: string): Promise<StoredRoadmapPayload | null> {
  const cached = await readRecord<StoredRoadmap>('roadmaps', userId + ':detail:' + slug)
  if (!cached) return null

  const records = await getOfflineProgress(userId)
  const byTopic = new Map(records.map((record) => [record.topicId, record]))
  const original = (cached.progress ?? {}) as StoredRoadmapPayload['progress']
  const entries = Array.isArray(original.entries) ? original.entries : []
  const mergedEntries = entries.map((entry) => {
    const local = byTopic.get(entry.topicId)
    if (!local) return entry
    const localTime = Date.parse(local.updatedAt) || 0
    const serverTime = entry.updatedAt ? Date.parse(entry.updatedAt) || 0 : 0
    return localTime >= serverTime ? { ...entry, status: local.status, updatedAt: local.updatedAt } : entry
  })
  const completed = mergedEntries.filter((entry) => entry.status === 'completed').length
  const progress = {
    ...original,
    entries: mergedEntries,
    completed,
    total: mergedEntries.length,
    percentage: mergedEntries.length ? Math.round(completed / mergedEntries.length * 100) : 0,
  }
  return { detail: cached.detail, progress }
}

export async function listOfflineRoadmaps(userId: string): Promise<Array<{ slug: string; title: string; savedAt: number }>> {
  const records = await readAll<StoredRoadmap>('roadmaps')
  return records
    .filter((record) => record.userId === userId && record.kind === 'detail')
    .map((record) => {
      const detail = record.detail as { title?: string }
      return { slug: record.slug, title: detail?.title ?? record.slug, savedAt: record.savedAt }
    })
    .sort((a, b) => b.savedAt - a.savedAt)
}

export async function isRoadmapSavedOffline(userId: string, slug: string): Promise<boolean> {
  return Boolean(await readRecord<StoredRoadmap>('roadmaps', userId + ':detail:' + slug))
}

export async function removeOfflineRoadmap(userId: string, slug: string): Promise<void> {
  await writeTransaction(['roadmaps'], (transaction) => {
    transaction.objectStore('roadmaps').delete(userId + ':detail:' + slug)
  })
}

export async function getOfflineProgress(userId: string): Promise<OfflineProgressRecord[]> {
  // Only unsynced records should override the last server snapshot while offline.
  return getQueuedProgress(userId)
}

export async function saveQueuedProgress(record: OfflineProgressRecord): Promise<void> {
  await writeTransaction(['progress', 'queue'], (transaction) => {
    transaction.objectStore('progress').put(record)
    transaction.objectStore('queue').put(record)
  })
}

export async function getQueuedProgress(userId: string): Promise<QueuedProgressRecord[]> {
  const records = await readAll<QueuedProgressRecord>('queue')
  return records
    .filter((record) => record.userId === userId)
    .sort((a, b) => Date.parse(a.updatedAt) - Date.parse(b.updatedAt))
}

export async function getQueuedProgressCount(userId: string): Promise<number> {
  return (await getQueuedProgress(userId)).length
}

export async function removeQueuedProgress(userId: string, topicId: string): Promise<void> {
  await writeTransaction(['queue'], (transaction) => {
    transaction.objectStore('queue').delete(userId + ':' + topicId)
  })
}


export type QueuedStudySession = {
  id: string
  userId: string
  idempotencyKey: string
  durationSeconds: number
  completedAt: string
}

type StoredStudyTarget = {
  id: string
  userId: string
  kind: 'target'
  minutes: number
  pending: boolean
}

type StoredStudyOverview = {
  id: string
  userId: string
  kind: 'overview'
  data: unknown
  savedAt: number
}


type StoredLearningOverview = {
  id: string
  userId: string
  data: unknown
  savedAt: number
}

export async function saveOfflineLearningOverview(userId: string, data: unknown): Promise<void> {
  await writeTransaction(['learningOverview'], (transaction) => {
    const record: StoredLearningOverview = { id: userId + ':overview', userId, data, savedAt: Date.now() }
    transaction.objectStore('learningOverview').put(record)
  })
}

export async function getOfflineLearningOverview(userId: string): Promise<unknown | null> {
  const record = await readRecord<StoredLearningOverview>('learningOverview', userId + ':overview')
  return record?.data ?? null
}

export async function saveOfflineStudyOverview(userId: string, data: unknown): Promise<void> {
  await writeTransaction(['studySettings'], (transaction) => {
    const record: StoredStudyOverview = { id: userId + ':overview', userId, kind: 'overview', data, savedAt: Date.now() }
    transaction.objectStore('studySettings').put(record)
  })
}

export async function getOfflineStudyOverview(userId: string): Promise<unknown | null> {
  const record = await readRecord<StoredStudyOverview>('studySettings', userId + ':overview')
  return record?.data ?? null
}

export async function saveOfflineStudyTarget(userId: string, minutes: number, pending: boolean): Promise<void> {
  await writeTransaction(['studySettings'], (transaction) => {
    const record: StoredStudyTarget = { id: userId + ':target', userId, kind: 'target', minutes, pending }
    transaction.objectStore('studySettings').put(record)
  })
}

export async function getOfflineStudyTarget(userId: string): Promise<{ minutes: number; pending: boolean } | null> {
  const record = await readRecord<StoredStudyTarget>('studySettings', userId + ':target')
  return record ? { minutes: record.minutes, pending: record.pending } : null
}

export async function saveQueuedStudySession(
  userId: string,
  idempotencyKey: string,
  durationSeconds: number,
  completedAt = new Date().toISOString(),
): Promise<void> {
  const record: QueuedStudySession = {
    id: userId + ':' + idempotencyKey,
    userId,
    idempotencyKey,
    durationSeconds,
    completedAt,
  }
  await writeTransaction(['studySessions'], (transaction) => {
    transaction.objectStore('studySessions').put(record)
  })
}

export async function getQueuedStudySessions(userId: string): Promise<QueuedStudySession[]> {
  const records = await readAll<QueuedStudySession>('studySessions')
  return records.filter((record) => record.userId === userId).sort((a, b) => Date.parse(a.completedAt) - Date.parse(b.completedAt))
}

export async function removeQueuedStudySession(userId: string, idempotencyKey: string): Promise<void> {
  await writeTransaction(['studySessions'], (transaction) => {
    transaction.objectStore('studySessions').delete(userId + ':' + idempotencyKey)
  })
}

export async function markOfflineStudyTargetSynced(userId: string): Promise<void> {
  const current = await getOfflineStudyTarget(userId)
  if (!current) return
  await saveOfflineStudyTarget(userId, current.minutes, false)
}

export async function getQueuedOfflineWorkCount(userId: string): Promise<number> {
  const [progress, sessions, target] = await Promise.all([
    getQueuedProgressCount(userId),
    getQueuedStudySessions(userId),
    getOfflineStudyTarget(userId),
  ])
  return progress + sessions.length + (target?.pending ? 1 : 0)
}


function removeOfflineTimer(userId: string): void {
  try { window.localStorage.removeItem('kalike.study-planner.active-session:' + userId) } catch { /* Ignore storage restrictions. */ }
}

export async function clearOfflineUserCacheKeepQueue(userId: string): Promise<void> {
  const [roadmaps, progress, profile, studySettings, learningOverview] = await Promise.all([
    readAll<StoredCatalog | StoredRoadmap>('roadmaps'),
    readAll<OfflineProgressRecord>('progress'),
    readRecord<StoredOfflineUser>('profile', 'active'),
    readAll<StoredStudyTarget | StoredStudyOverview>('studySettings'),
    readAll<StoredLearningOverview>('learningOverview'),
  ])
  await writeTransaction(['roadmaps', 'progress', 'profile', 'studySettings', 'learningOverview'], (transaction) => {
    const roadmapStore = transaction.objectStore('roadmaps')
    for (const record of roadmaps) if (record.userId === userId) roadmapStore.delete(record.id)
    const progressStore = transaction.objectStore('progress')
    for (const record of progress) if (record.userId === userId) progressStore.delete(record.id)
    const queueStore = transaction.objectStore('queue')
    for (const record of queue) if (record.userId === userId) queueStore.delete(record.id)
    if (profile?.user.id === userId) transaction.objectStore('profile').delete('active')
    const settingsStore = transaction.objectStore('studySettings')
    for (const record of studySettings) {
      if (record.userId !== userId) continue
      if (record.kind === 'overview' || (record.kind === 'target' && !record.pending)) settingsStore.delete(record.id)
    }
    const learningStore = transaction.objectStore('learningOverview')
    for (const record of learningOverview) if (record.userId === userId) learningStore.delete(record.id)
  })
  removeOfflineTimer(userId)
}

export async function clearOfflineUserData(userId: string): Promise<void> {
  const [roadmaps, progress, queue, profile, studySessions, studySettings, learningOverview] = await Promise.all([
    readAll<StoredCatalog | StoredRoadmap>('roadmaps'),
    readAll<OfflineProgressRecord>('progress'),
    readAll<QueuedProgressRecord>('queue'),
    readRecord<StoredOfflineUser>('profile', 'active'),
    readAll<QueuedStudySession>('studySessions'),
    readAll<StoredStudyTarget | StoredStudyOverview>('studySettings'),
    readAll<StoredLearningOverview>('learningOverview'),
  ])
  await writeTransaction(['roadmaps', 'progress', 'queue', 'profile', 'studySessions', 'studySettings', 'learningOverview'], (transaction) => {
    const roadmapStore = transaction.objectStore('roadmaps')
    for (const record of roadmaps) if (record.userId === userId) roadmapStore.delete(record.id)
    const progressStore = transaction.objectStore('progress')
    for (const record of progress) if (record.userId === userId) progressStore.delete(record.id)
    const queueStore = transaction.objectStore('queue')
    for (const record of queue) if (record.userId === userId) queueStore.delete(record.id)
    if (profile?.user.id === userId) transaction.objectStore('profile').delete('active')
    const studySessionStore = transaction.objectStore('studySessions')
    for (const record of studySessions) if (record.userId === userId) studySessionStore.delete(record.id)
    const studySettingsStore = transaction.objectStore('studySettings')
    for (const record of studySettings) if (record.userId === userId) studySettingsStore.delete(record.id)
    const learningOverviewStore = transaction.objectStore('learningOverview')
    for (const record of learningOverview) if (record.userId === userId) learningOverviewStore.delete(record.id)
  })
  removeOfflineTimer(userId)
}
