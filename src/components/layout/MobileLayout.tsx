import { Suspense, useEffect } from 'react'
import { ClipboardListIcon, HomeIcon, ShoppingCartIcon, StoreIcon, type LucideIcon } from 'lucide-react'
import { NavLink, Outlet } from 'react-router'
import { PageLoading } from './PageLoading'
import { useAuth } from '@/auth/auth-context'
import { OrderSyncAgent } from '@/features/sales/offline/OrderSyncAgent'
import { useOrderQueue } from '@/features/sales/offline/order-queue'
import { cn } from '@/lib/utils'
import { AppLogo } from './AppLogo'
import { OfflineBanner } from './OfflineBanner'
import { UserAvatar } from './UserAvatar'

interface TabItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

const TABS: TabItem[] = [
  { to: '/preventa', label: 'Inicio', icon: HomeIcon, end: true },
  { to: '/preventa/pedido', label: 'Nuevo pedido', icon: ShoppingCartIcon },
  { to: '/preventa/pedidos', label: 'Mis pedidos', icon: ClipboardListIcon },
  { to: '/preventa/clientes', label: 'Clientes', icon: StoreIcon },
]

/**
 * App del preventista (celular, una mano): barra superior mínima y navegación ABAJO,
 * al alcance del pulgar, con áreas táctiles de 64px. La cuenta se abre desde el avatar.
 */
export function MobileLayout() {
  const { user } = useAuth()
  const queue = useOrderQueue(user?.id)
  const unsent = queue.length
  const needsReview = queue.some((i) => i.status === 'conflict' || i.status === 'rejected')

  // Precarga las pantallas de pedidos: si la señal se corta antes de abrirlas (y antes de que el
  // service worker termine de instalarse), igual están en memoria.
  useEffect(() => {
    void Promise.all([
      import('@/features/sales/OrderCartPage'),
      import('@/features/sales/MyOrdersPage'),
      import('@/features/sales/SalesOrderDetailPage'),
      import('@/features/sales/SalesCustomersPage'),
    ]).catch(() => undefined)
  }, [])

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <OrderSyncAgent reviewPath="/preventa/pedidos" />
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
          {TABS.map(({ to, label, icon: Icon, end }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'relative flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors',
                    isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                  )
                }
              >
                <Icon className="size-6" />
                {label}
                {to === '/preventa/pedidos' && unsent > 0 && (
                  <span
                    className={cn(
                      'absolute top-1.5 left-1/2 ml-2 flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[11px] font-bold',
                      needsReview ? 'bg-destructive text-white' : 'bg-warning text-warning-foreground',
                    )}
                    aria-label={`${unsent} sin enviar`}
                  >
                    {unsent}
                  </span>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
