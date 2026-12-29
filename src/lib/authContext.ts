import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'

export type AuthUser = { id: string; fullName: string; email: string; mobile: string; role: 'student' | 'admin' }
export type AuthState = {
  user: AuthUser | null
  loading: boolean
  serverAvailable: boolean | null
  authError: string | null
  login: (email: string, password: string, audience?: 'student' | 'admin') => Promise<AuthUser>
  register: (form: FormData) => Promise<AuthUser>
  logout: () => Promise<void>
  logoutAll: () => Promise<void>
  reload: () => Promise<AuthUser | null>
}
export const AuthContext = createContext<AuthState | null>(null)
export function useAuth() {
  const state = useContext(AuthContext)
  if (!state) throw new Error('useAuth must be used inside AuthProvider')
  return state
}
export type AuthProviderProps = { children: ReactNode }
