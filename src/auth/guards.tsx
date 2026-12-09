import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import type { UserRole } from '@/api/types'
import { SplashScreen } from '@/components/layout/SplashScreen'
import { ForbiddenPage } from '@/pages/ForbiddenPage'
import { homePathFor, useAuth } from './auth-context'

/** Exige sesión (y opcionalmente uno de los roles). Si no hay sesión, al login recordando a dónde iba. */
export function RequireAuth({ roles, children }: { roles?: UserRole[]; children?: ReactNode }) {
  const { status, user } = useAuth()
  const location = useLocation()

  if (status === 'loading') return <SplashScreen />
  if (status === 'anonymous' || !user)
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  if (roles && !roles.includes(user.role)) return <ForbiddenPage />

  return children ?? <Outlet />
}

/** "/" => la pantalla de inicio que corresponde al rol. */
export function HomeRedirect() {
  const { user } = useAuth()
  return <Navigate to={user ? homePathFor(user.role) : '/login'} replace />
}

/** Para /login: si ya estás logueado no tiene sentido verlo. */
export function RedirectIfAuthenticated({ children }: { children: ReactNode }) {
  const { status, user } = useAuth()
  if (status === 'loading') return <SplashScreen />
  if (status === 'authenticated' && user) return <Navigate to={homePathFor(user.role)} replace />
  return children
}
