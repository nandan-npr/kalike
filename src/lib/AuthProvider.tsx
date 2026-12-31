import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { api, ApiError } from './api'
import { AuthContext } from './authContext'
import type { AuthProviderProps, AuthUser } from './authContext'
import { useProgressStore } from './progress'

const SESSION_RETRY_DELAYS = [700]

function isTransientSessionError(error: unknown) {
  return error instanceof ApiError && (error.status === 0 || error.status === 502 || error.status === 503 || error.status === 504)
}

function wait(milliseconds: number) {
  return new Promise((resolve) => window.setTimeout(resolve, milliseconds))
}

export function AuthProvider({ children }: AuthProviderProps) {
  const location = useLocation()
  const restoreStarted = useRef(false)
  const [user, setUser] = useState<AuthUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [serverAvailable, setServerAvailable] = useState<boolean | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    restoreStarted.current = true
    setLoading(true)
    setAuthError(null)
    let lastError: unknown

    for (let attempt = 0; attempt <= SESSION_RETRY_DELAYS.length; attempt += 1) {
      try {
        const result = await api<{ user: AuthUser }>('/auth/me')
        setUser(result.user)
        setServerAvailable(true)
        setAuthError(null)
        setLoading(false)
        return result.user
      } catch (error) {
        lastError = error
        if (!isTransientSessionError(error) || attempt === SESSION_RETRY_DELAYS.length) break
        await wait(SESSION_RETRY_DELAYS[attempt]!)
      }
    }

    setUser(null)
    setServerAvailable(!(lastError instanceof ApiError) || lastError.status !== 0)
    setAuthError(lastError instanceof ApiError && lastError.status !== 401 ? lastError.message : null)
    setLoading(false)
    return null
  }, [])

  useEffect(() => {
    const path = location.pathname
    const requiresSession = path === '/app' || path.startsWith('/app/')
      || path === '/admin' || (path.startsWith('/admin/') && path !== '/admin/login')
    if (!requiresSession || restoreStarted.current || user) return
    restoreStarted.current = true
    void reload()
  }, [location.pathname, reload, user])

  useEffect(() => { useProgressStore.getState().clear() }, [user?.id])

  const login = useCallback(async (email: string, password: string, audience: 'student' | 'admin' = 'student') => {
    const path = audience === 'admin' ? '/auth/admin/login' : '/auth/login'
    const result = await api<{ user: AuthUser }>(path, { method: 'POST', body: { email, password } })
    restoreStarted.current = true
    setUser(result.user); setServerAvailable(true); setAuthError(null); setLoading(false)
    return result.user
  }, [])
  const register = useCallback(async (form: FormData) => {
    const result = await api<{ user: AuthUser }>('/auth/register', { method: 'POST', body: form })
    restoreStarted.current = true
    setUser(result.user); setServerAvailable(true); setAuthError(null); setLoading(false)
    return result.user
  }, [])
  const logout = useCallback(async () => {
    try {
      await api('/auth/logout', { method: 'POST' })
      restoreStarted.current = false
      setUser(null); setLoading(false); setAuthError(null)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        restoreStarted.current = false
        setUser(null); setLoading(false); setAuthError(null)
        return
      }
      throw error
    }
  }, [])
  const logoutAll = useCallback(async () => {
    await api('/auth/logout-all', { method: 'POST' })
    restoreStarted.current = false
    setUser(null); setLoading(false); setAuthError(null)
  }, [])

  const value = useMemo(() => ({ user, loading, serverAvailable, authError, login, register, logout, logoutAll, reload }), [user, loading, serverAvailable, authError, login, register, logout, logoutAll, reload])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
