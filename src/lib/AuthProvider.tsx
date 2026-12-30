import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, ApiError } from './api'
import { AuthContext } from './authContext'
import type { AuthProviderProps, AuthUser } from './authContext'
import { syncQueuedOfflineWork, useProgressStore } from './progress'
import {
  clearOfflineUserData,
  clearOfflineUserCacheKeepQueue,
  getQueuedOfflineWorkCount,
  clearPendingOfflineLogout,
  getOfflineProgress,
  getOfflineUser,
  getPendingOfflineLogoutUserId,
  saveOfflineUser,
  setPendingOfflineLogoutUserId,
} from './offline'

async function saveOfflineIdentity(user: AuthUser) {
  if (user.role === 'student') {
    await saveOfflineUser(user).catch(() => undefined)
    return
  }
  const cached = await getOfflineUser().catch(() => null)
  if (cached) await clearOfflineUserData(cached.id).catch(() => undefined)
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [serverAvailable, setServerAvailable] = useState<boolean | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const pendingLogoutUserId = getPendingOfflineLogoutUserId()
    if (pendingLogoutUserId) {
      if (!navigator.onLine) {
        setUser(null); setServerAvailable(false); setAuthError(null); setLoading(false)
        return null
      }
      try {
        const remaining = await syncQueuedOfflineWork(pendingLogoutUserId)
        if (remaining > 0) {
          setUser(null); setServerAvailable(false); setAuthError(null); setLoading(false)
          return null
        }
        try {
          await api('/auth/logout', { method: 'POST' })
        } catch (error) {
          if (!(error instanceof ApiError) || error.status !== 401) throw error
        }
        await clearOfflineUserData(pendingLogoutUserId).catch(() => undefined)
        clearPendingOfflineLogout()
      } catch {
        setUser(null); setServerAvailable(false); setAuthError(null); setLoading(false)
        return null
      }
    }

    try {
      const result = await api<{ user: AuthUser }>('/auth/me')
      await saveOfflineIdentity(result.user)
      setUser(result.user); setServerAvailable(true); setAuthError(null)
      return result.user
    } catch (error) {
      if (error instanceof ApiError && error.status === 0) {
        const cachedUser = await getOfflineUser().catch(() => null)
        if (cachedUser) {
          setUser(cachedUser); setServerAvailable(false); setAuthError(null)
          return cachedUser
        }
      }
      setUser(null)
      setServerAvailable(!(error instanceof ApiError) || error.status !== 0)
      setAuthError(error instanceof ApiError && error.status !== 0 ? error.message : null)
      return null
    } finally { setLoading(false) }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => { void reload() }, 0)
    return () => window.clearTimeout(timer)
  }, [reload])

  useEffect(() => {
    if (!user?.id || serverAvailable !== false) {
      useProgressStore.getState().clear()
      return
    }
    let active = true
    void getOfflineProgress(user.id).then((records) => {
      if (active) useProgressStore.getState().hydrate(records)
    }).catch(() => undefined)
    return () => { active = false }
  }, [user?.id, serverAvailable])

  useEffect(() => {
    const handleOnline = () => { void reload() }
    window.addEventListener('online', handleOnline)
    return () => window.removeEventListener('online', handleOnline)
  }, [reload])

  const login = useCallback(async (email: string, password: string, audience: 'student' | 'admin' = 'student') => {
    const path = audience === 'admin' ? '/auth/admin/login' : '/auth/login'
    const result = await api<{ user: AuthUser }>(path, { method: 'POST', body: { email, password } })
    const pendingLogoutUserId = getPendingOfflineLogoutUserId()
    if (pendingLogoutUserId && pendingLogoutUserId !== result.user.id) throw new Error('Sign in with the account that has pending offline changes before switching accounts.')
    clearPendingOfflineLogout()
    await saveOfflineIdentity(result.user)
    setUser(result.user); setServerAvailable(true); setAuthError(null); setLoading(false)
    return result.user
  }, [])

  const register = useCallback(async (form: FormData) => {
    if (getPendingOfflineLogoutUserId()) throw new Error('Sign in with the account that has pending offline changes before creating another account.')
    const result = await api<{ user: AuthUser }>('/auth/register', { method: 'POST', body: form })
    clearPendingOfflineLogout()
    await saveOfflineIdentity(result.user)
    setUser(result.user); setServerAvailable(true); setAuthError(null); setLoading(false)
    return result.user
  }, [])

  const logout = useCallback(async () => {
    if (user?.id && navigator.onLine) {
      await syncQueuedOfflineWork(user.id)
      const pending = await getQueuedOfflineWorkCount(user.id)
      if (pending > 0) throw new Error('Your offline changes are still waiting to sync. Stay signed in until they finish syncing.')
    }
    try {
      await api('/auth/logout', { method: 'POST' })
      if (user?.id) await clearOfflineUserData(user.id)
      clearPendingOfflineLogout()
      setUser(null); setLoading(false); setAuthError(null)
    } catch (error) {
      if (error instanceof ApiError && (error.status === 401 || error.status === 0)) {
        if (error.status === 0 && user?.id) {
          setPendingOfflineLogoutUserId(user.id)
          await clearOfflineUserCacheKeepQueue(user.id).catch(() => undefined)
        } else if (user?.id) {
          await clearOfflineUserData(user.id).catch(() => undefined)
        }
        setUser(null); setLoading(false); setServerAvailable(error.status !== 0); setAuthError(null)
        return
      }
      throw error
    }
  }, [user?.id])

  const logoutAll = useCallback(async () => {
    if (user?.id) {
      await syncQueuedOfflineWork(user.id)
      if (await getQueuedOfflineWorkCount(user.id)) throw new Error('Your offline changes are still waiting to sync. Stay signed in until they finish syncing.')
    }
    await api('/auth/logout-all', { method: 'POST' })
    if (user?.id) await clearOfflineUserData(user.id)
    clearPendingOfflineLogout()
    setUser(null); setLoading(false); setAuthError(null)
  }, [user?.id])

  const value = useMemo(() => ({ user, loading, serverAvailable, authError, login, register, logout, logoutAll, reload }), [user, loading, serverAvailable, authError, login, register, logout, logoutAll, reload])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
