import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'

type QuerySnapshot<T> = {
  data: T | undefined
  error: Error | null
  updatedAt: number
  isFetching: boolean
}

type QueryEntry = {
  snapshot: QuerySnapshot<unknown>
  promise: Promise<unknown> | null
  listeners: Set<() => void>
  lastTouched: number
}

const entries = new Map<string, QueryEntry>()
const emptySnapshot: QuerySnapshot<never> = Object.freeze({
  data: undefined,
  error: null,
  updatedAt: 0,
  isFetching: false,
})

function entryFor(key: string): QueryEntry {
  let entry = entries.get(key)
  if (!entry) {
    entry = { snapshot: emptySnapshot, promise: null, listeners: new Set(), lastTouched: Date.now() }
    entries.set(key, entry)
  }
  entry.lastTouched = Date.now()
  if (entries.size > 80) {
    for (const [candidateKey, candidate] of entries) {
      if (entries.size <= 64) break
      if (candidate.listeners.size === 0 && !candidate.promise && candidateKey !== key) entries.delete(candidateKey)
    }
  }
  return entry
}

function publish(entry: QueryEntry, snapshot: QuerySnapshot<unknown>) {
  entry.snapshot = snapshot
  entry.lastTouched = Date.now()
  entry.listeners.forEach((listener) => listener())
}

function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error('The requested information could not be loaded.')
}

function runQuery<T>(entry: QueryEntry, fetcher: () => Promise<T>): Promise<T> {
  if (entry.promise) return entry.promise as Promise<T>

  publish(entry, { ...entry.snapshot, isFetching: true, error: entry.snapshot.data === undefined ? null : entry.snapshot.error })
  const request = fetcher()
    .then((data) => {
      publish(entry, { data, error: null, updatedAt: Date.now(), isFetching: false })
      return data
    })
    .catch((failure: unknown) => {
      publish(entry, { ...entry.snapshot, error: toError(failure), isFetching: false })
      throw failure
    })
    .finally(() => { entry.promise = null })

  entry.promise = request
  return request
}

export function prefetchApiQuery<T>(key: string, fetcher: () => Promise<T>, staleTimeMs = 45_000) {
  const entry = entryFor(key)
  if (entry.snapshot.data !== undefined && Date.now() - entry.snapshot.updatedAt < staleTimeMs) return
  void runQuery(entry, fetcher).catch(() => undefined)
}

export function invalidateApiQueryCache(scope: string) {
  for (const [key, entry] of entries) {
    if (!key.startsWith(scope)) continue
    publish(entry, { ...entry.snapshot, updatedAt: 0 })
  }
}

export function clearApiQueryCache(scope?: string) {
  for (const [key, entry] of entries) {
    if (scope && !key.startsWith(scope)) continue
    publish(entry, emptySnapshot)
    if (!entry.promise) entries.delete(key)
  }
}

export function useApiQuery<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: { enabled?: boolean; staleTimeMs?: number } = {},
) {
  const { enabled = true, staleTimeMs = 45_000 } = options
  const entry = entryFor(key)
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher

  const subscribe = useCallback((listener: () => void) => {
    entry.listeners.add(listener)
    return () => { entry.listeners.delete(listener) }
  }, [entry])
  const getSnapshot = useCallback(() => entry.snapshot, [entry])
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  const refetch = useCallback(async () => {
    await runQuery(entry, () => fetcherRef.current())
  }, [entry])

  const setData = useCallback((next: T | ((current: T | undefined) => T | undefined)) => {
    const current = entry.snapshot.data as T | undefined
    const value = typeof next === 'function' ? (next as (current: T | undefined) => T | undefined)(current) : next
    if (value !== undefined) publish(entry, { data: value, error: null, updatedAt: Date.now(), isFetching: entry.snapshot.isFetching })
  }, [entry])

  useEffect(() => {
    if (!enabled) return
    const refreshIfStale = () => {
      if (Date.now() - entry.snapshot.updatedAt >= staleTimeMs) {
        void runQuery(entry, () => fetcherRef.current()).catch(() => undefined)
      }
    }
    refreshIfStale()
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshIfStale()
    }
    window.addEventListener('focus', refreshIfStale)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      window.removeEventListener('focus', refreshIfStale)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [enabled, entry, staleTimeMs])

  return {
    data: snapshot.data as T | undefined,
    error: snapshot.error,
    isLoading: snapshot.data === undefined && snapshot.isFetching,
    isFetching: snapshot.isFetching,
    updatedAt: snapshot.updatedAt,
    refetch,
    setData,
  }
}
