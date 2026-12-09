import { Suspense } from 'react'
import { HomeIcon, ShoppingCartIcon, StoreIcon, UserIcon, type LucideIcon } from 'lucide-react'
import { NavLink, Outlet } from 'react-router'
import { PageLoading } from './PageLoading'
import { useAuth } from '@/auth/auth-context'
import { cn } from '@/lib/utils'
import { AppLogo } from './AppLogo'
import { OfflineBanner } from './OfflineBanner'
import { UserAvatar } from './UserAvatar'

interface TabItem {
  to: string
  label: string
  icon: LucideIcon
  comingIn?: string
  end?: boolean
}

const TABS: TabItem[] = [
  { to: '/preventa', label: 'Inicio', icon: HomeIcon, end: true },
  { to: '/preventa/pedido', label: 'Pedido', icon: ShoppingCartIcon, comingIn: 'Fase 4' },
  { to: '/preventa/clientes', label: 'Clientes', icon: StoreIcon },
  { to: '/preventa/cuenta', label: 'Cuenta', icon: UserIcon },
]

/**
 * App del preventista (celular, una mano): barra superior mínima y navegación ABAJO,
 * al alcance del pulgar, con áreas táctiles de 64px.
 */
export function MobileLayout() {
  const { user } = useAuth()

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center justify-between px-4">
          <AppLogo />
          {user && (
            <NavLink to="/preventa/cuenta" aria-label="Mi cuenta">
              <UserAvatar name={user.fullName} />
            </NavLink>
          )}
        </div>
        <OfflineBanner />
      </header>

      <main className="mx-auto w-full max-w-xl flex-1 px-4 pt-4 pb-28">
        <Suspense fallback={<PageLoading />}>
            <Outlet />
          </Suspense>
      </main>

      <nav
        aria-label="Navegación"
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
      >
        <ul className="mx-auto grid max-w-xl grid-cols-4">
          {TABS.map(({ to, label, icon: Icon, comingIn, end }) => (
            <li key={to}>
              {comingIn ? (
                <span className="flex h-16 flex-col items-center justify-center gap-1 text-xs text-muted-foreground/50" title={`Llega en la ${comingIn}`}>
                  <Icon className="size-6" />
                  {label}
                </span>
              ) : (
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      'flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors',
                      isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                    )
                  }
                >
                  <Icon className="size-6" />
                  {label}
                </NavLink>
              )}
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
