import { Suspense, useState } from 'react'
import {
  BoxesIcon,
  ClipboardCheckIcon,
  ClipboardListIcon,
  ContainerIcon,
  LayoutDashboardIcon,
  MenuIcon,
  PackageIcon,
  SmartphoneIcon,
  StoreIcon,
  TagsIcon,
  TruckIcon,
  UsersIcon,
  type LucideIcon,
} from 'lucide-react'
import { NavLink, Outlet } from 'react-router'
import { PageLoading } from './PageLoading'
import type { UserRole } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { OrderSyncAgent } from '@/features/sales/offline/OrderSyncAgent'
import { cn } from '@/lib/utils'
import { AppLogo } from './AppLogo'
import { OfflineBanner } from './OfflineBanner'
import { UserMenu } from './UserMenu'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  roles?: UserRole[]
  /** Módulo todavía no construido: se muestra deshabilitado con la fase en la que llega. */
  comingIn?: string
  end?: boolean
}

const NAV_ITEMS: NavItem[] = [
  { to: '/admin', label: 'Inicio', icon: LayoutDashboardIcon, end: true },
  { to: '/admin/productos', label: 'Productos y precios', icon: PackageIcon },
  { to: '/admin/pedidos', label: 'Pedidos y remitos', icon: ClipboardListIcon },
  { to: '/admin/stock', label: 'Stock', icon: BoxesIcon, end: true },
  { to: '/admin/stock/cortes', label: 'Cortes de stock', icon: ClipboardCheckIcon },
  { to: '/admin/ingresos', label: 'Ingresos de mercadería', icon: TruckIcon },
  { to: '/admin/clientes', label: 'Clientes', icon: StoreIcon },
  { to: '/admin/categorias', label: 'Categorías', icon: TagsIcon },
  { to: '/admin/proveedores', label: 'Proveedores', icon: ContainerIcon },
  { to: '/admin/usuarios', label: 'Usuarios', icon: UsersIcon, roles: ['Admin'] },
  { to: '/preventa', label: 'Vista preventa', icon: SmartphoneIcon, roles: ['Admin'] },
]

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { hasRole } = useAuth()
  const items = NAV_ITEMS.filter((item) => !item.roles || hasRole(...item.roles))

  return (
    <nav className="flex flex-1 flex-col gap-1 p-3" aria-label="Menú principal">
      {items.map(({ to, label, icon: Icon, comingIn, end }) =>
        comingIn ? (
          <span
            key={to}
            className="flex cursor-not-allowed items-center gap-3 rounded-md px-3 py-2.5 text-sm text-sidebar-foreground/45"
            title={`Llega en la ${comingIn}`}
          >
            <Icon className="size-5" />
            <span className="flex-1">{label}</span>
            <span className="rounded bg-sidebar-accent px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide">{comingIn}</span>
          </span>
        ) : (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-sidebar-primary text-sidebar-primary-foreground'
                  : 'text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
              )
            }
          >
            <Icon className="size-5" />
            {label}
          </NavLink>
        ),
      )}
    </nav>
  )
}

/** Back-office (PC): menú lateral fijo. En pantallas chicas el menú se abre como panel. */
export function BackofficeLayout() {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className="flex min-h-dvh">
      {/* Pedidos que el Admin tomó desde la PC y quedaron sin enviar (corte de red) */}
      <OrderSyncAgent reviewPath="/admin/pedidos" />
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground lg:flex">
        <div className="flex h-16 items-center border-b border-sidebar-border px-5">
          <AppLogo textClassName="text-white" />
        </div>
        <SidebarNav />
        <div className="border-t border-sidebar-border p-3">
          <UserMenu accountPath="/admin/cuenta" className="w-full hover:bg-sidebar-accent" />
        </div>
      </aside>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent className="bg-sidebar text-sidebar-foreground">
          <SheetTitle className="sr-only">Menú</SheetTitle>
          <SheetDescription className="sr-only">Navegación del back-office</SheetDescription>
          <div className="flex h-16 items-center border-b border-sidebar-border px-5">
            <AppLogo textClassName="text-white" />
          </div>
          <SidebarNav onNavigate={() => setMenuOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <OfflineBanner />
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b bg-card/90 px-4 backdrop-blur lg:hidden">
          <Button variant="ghost" size="icon" onClick={() => setMenuOpen(true)} aria-label="Abrir menú">
            <MenuIcon className="size-6" />
          </Button>
          <AppLogo />
          <UserMenu accountPath="/admin/cuenta" />
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          <Suspense fallback={<PageLoading />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  )
}
