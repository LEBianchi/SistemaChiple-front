import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { isApiError } from '@/api/errors'
import * as http from '@/api/http'
import type { UserDto, UserRole } from '@/api/types'
import { AuthContext, type AuthContextValue, type AuthStatus } from './auth-context'
import { authEvents, type SessionEndReason } from './auth-events'
import { tokenStore } from './token-store'

const SESSION_END_MESSAGES: Partial<Record<SessionEndReason, string>> = {
  session_expired: 'Tu sesión venció por inactividad. Ingresá de nuevo.',
  session_revoked: 'Tu sesión fue cerrada. Ingresá de nuevo.',
  user_inactive: 'Tu usuario fue desactivado.',
  invalid_refresh_token: 'Tu sesión ya no es válida. Ingresá de nuevo.',
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [status, setStatus] = useState<AuthStatus>('loading')
  const [user, setUser] = useState<UserDto | null>(null)
  const [offlineSession, setOfflineSession] = useState(false)

  // Arranque: si hay refresh token guardado, intentamos retomar la sesión.
  useEffect(() => {
    let cancelled = false

    async function restore() {
      if (!(await tokenStore.getRefreshToken())) {
        if (!cancelled) setStatus('anonymous')
        return
      }
      try {
        const ok = await http.refreshSession()
        if (cancelled) return
        if (ok) {
          setUser((await tokenStore.getCachedUser()) ?? null)
          setStatus('authenticated')
        } else {
          setStatus('anonymous')
        }
      } catch (error) {
        // Sin red: dejamos entrar con el usuario guardado (la sesión se valida al volver la señal).
        const cached = await tokenStore.getCachedUser()
        if (cancelled) return
        if (isApiError(error) && error.isNetworkError && cached) {
          setUser(cached)
          setOfflineSession(true)
          setStatus('authenticated')
        } else {
          setStatus('anonymous')
        }
      }
    }

    void restore()
    return () => {
      cancelled = true
    }
  }, [])

  // Al volver la señal revalidamos una sesión que arrancó offline.
  useEffect(() => {
    if (!offlineSession) return
    const onOnline = () => {
      http.refreshSession().then((ok) => ok && setOfflineSession(false)).catch(() => undefined)
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [offlineSession])

  // Eventos del cliente HTTP (y de otras pestañas).
  useEffect(
    () =>
      authEvents.subscribe((event) => {
        if (event.type === 'user-updated') {
          setUser(event.user)
          setStatus('authenticated')
          return
        }
        setUser(null)
        setOfflineSession(false)
        setStatus('anonymous')
        queryClient.clear() // nada de datos del usuario anterior en cache
        const message = SESSION_END_MESSAGES[event.reason]
        if (message) toast.warning(message)
      }),
    [queryClient],
  )

  const login = useCallback(async (username: string, password: string) => {
    const auth = await http.login(username, password)
    return auth.user
  }, [])

  const logout = useCallback(() => http.logout(), [])

  const hasRole = useCallback((...roles: UserRole[]) => !!user && roles.includes(user.role), [user])

  const value = useMemo<AuthContextValue>(
    () => ({ status, user, offlineSession, login, logout, hasRole }),
    [status, user, offlineSession, login, logout, hasRole],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}
