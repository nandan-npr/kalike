import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, ApiError } from './api'
import { AuthContext } from './authContext'
import type { AuthProviderProps, AuthUser } from './authContext'
import { useProgressStore } from './progress'

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [serverAvailable, setServerAvailable] = useState<boolean | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    try {
      const result = await api<{ user: AuthUser }>('/auth/me')
      setUser(result.user); setServerAvailable(true); setAuthError(null)
      return result.user
    } catch (error) {
      setUser(null)
      setServerAvailable(!(error instanceof ApiError) || error.status !== 0)
      setAuthError(error instanceof ApiError && error.status !== 401 ? error.message : null)
      return null
    } finally { setLoading(false) }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => { void reload() }, 0)
    return () => window.clearTimeout(timer)
  }, [reload])
  useEffect(() => { useProgressStore.getState().clear() }, [user?.id])

  const login = useCallback(async (email: string, password: string, audience: 'student' | 'admin' = 'student') => {
    const path = audience === 'admin' ? '/auth/admin/login' : '/auth/login'
    const result = await api<{ user: AuthUser }>(path, { method: 'POST', body: { email, password } })
    setUser(result.user); setServerAvailable(true); setAuthError(null); setLoading(false)
    return result.user
  }, [])
  const register = useCallback(async (form: FormData) => {
    const result = await api<{ user: AuthUser }>('/auth/register', { method: 'POST', body: form })
    setUser(result.user); setServerAvailable(true); setAuthError(null); setLoading(false)
    return result.user
  }, [])
  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' })
      setUser(null); setLoading(false); setAuthError(null)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setUser(null); setLoading(false); setAuthError(null)
        return
      }
      throw error
    }
  }, [])
  const logoutAll = useCallback(async () => {
    await api('/auth/logout-all', { method: 'POST' })
    setUser(null); setLoading(false); setAuthError(null)
  }, [])

  const value = useMemo(() => ({ user, loading, serverAvailable, authError, login, register, logout, logoutAll, reload }), [user, loading, serverAvailable, authError, login, register, logout, logoutAll, reload])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
