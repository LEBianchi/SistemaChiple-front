import { createContext, use } from 'react'
import type { UserDto, UserRole } from '@/api/types'

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous'

export interface AuthContextValue {
  status: AuthStatus
  user: UserDto | null
  /** true si arrancó sin señal usando el usuario guardado (se revalida al volver la red). */
  offlineSession: boolean
  login: (username: string, password: string) => Promise<UserDto>
  logout: () => Promise<void>
  hasRole: (...roles: UserRole[]) => boolean
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const context = use(AuthContext)
  if (!context) throw new Error('useAuth debe usarse dentro de <AuthProvider>')
  return context
}

/** A dónde va cada rol al entrar. */
export function homePathFor(role: UserRole): string {
  return role === 'Salesperson' ? '/preventa' : '/admin'
}
