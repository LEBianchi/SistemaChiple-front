import { useQuery } from '@tanstack/react-query'
import { BoxesIcon, CameraIcon, ClipboardCheckIcon, PackageIcon, StoreIcon, TruckIcon, UsersIcon, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router'
import { apiRequest } from '@/api/http'
import { useAuth } from '@/auth/auth-context'
import { Badge } from '@/components/ui/badge'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useStockSummary } from '@/features/stock/api'
import { cn, formatNumber } from '@/lib/utils'

interface ModuleCard {
  title: string
  description: string
  icon: LucideIcon
  to?: string
  comingIn?: string
  adminOnly?: boolean
}

const MODULES: ModuleCard[] = [
  { title: 'Ingresar mercadería', description: 'Cargá lo que llegó del proveedor (con escáner o buscando).', icon: TruckIcon, to: '/admin/ingresos/nuevo' },
  { title: 'Productos y precios', description: 'Catálogo, código de barras, precio final por bulto y stock mínimo.', icon: PackageIcon, to: '/admin/productos' },
  { title: 'Stock', description: 'Semáforo de stock y kardex por producto.', icon: BoxesIcon, to: '/admin/stock' },
  { title: 'Clientes', description: 'Kioscos y cartera de cada preventista.', icon: StoreIcon, to: '/admin/clientes' },
  { title: 'Usuarios', description: 'Altas, roles, blanqueo de contraseñas y bajas.', icon: UsersIcon, to: '/admin/usuarios', adminOnly: true },
  { title: 'Corte de stock', description: 'Contá el depósito (todo o una parte) y ajustá las diferencias.', icon: ClipboardCheckIcon, to: '/admin/stock/cortes' },
  { title: 'Ingreso por foto de factura', description: 'Sacale una foto a la factura del proveedor y se arma el ingreso.', icon: CameraIcon, to: '/admin/ingresos/factura' },
]

function ApiStatus() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => apiRequest<unknown>('/health', { auth: false }),
    refetchInterval: 60_000,
    retry: false,
  })
  const ok = health.isSuccess
  return (
    <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
      <span className={`size-2.5 rounded-full ${health.isPending ? 'bg-muted-foreground/40' : ok ? 'bg-success' : 'bg-destructive'}`} />
      {health.isPending ? 'Verificando servidor…' : ok ? 'Servidor en línea' : 'Servidor sin respuesta'}
    </span>
  )
}

/** Alerta de reposición: cuántos productos activos están sin stock o bajo el mínimo. */
function StockAlert() {
  const summary = useStockSummary()
  if (!summary.data) return null
  const { out, low } = summary.data
  if (out === 0 && low === 0) return null
  return (
    <Link
      to="/admin/stock"
      className={cn(
        'flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl border p-4 transition-shadow hover:shadow-md',
        out > 0 ? 'border-destructive/40 bg-destructive/5' : 'border-warning/50 bg-warning/10',
      )}
    >
      <span className="font-semibold">Para reponer:</span>
      {out > 0 && (
        <span className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-destructive" /> {formatNumber(out)} sin stock
        </span>
      )}
      {low > 0 && (
        <span className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-warning" /> {formatNumber(low)} con stock bajo
        </span>
      )}
      <span className="ml-auto text-sm text-primary">Ver stock →</span>
    </Link>
  )
}

export function BackofficeHome() {
  const { user, hasRole } = useAuth()
  const firstName = user?.fullName.split(' ')[0] ?? ''
  const modules = MODULES.filter((m) => !m.adminOnly || hasRole('Admin'))

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold sm:text-3xl">Hola, {firstName}</h1>
          <p className="text-muted-foreground">Panel de gestión de la distribuidora.</p>
        </div>
        <ApiStatus />
      </div>

      <StockAlert />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {modules.map(({ title, description, icon: Icon, to, comingIn }) => {
          const content = (
            <Card className={to ? 'h-full transition-shadow hover:shadow-md' : 'h-full opacity-70'}>
              <CardHeader>
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex size-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                    <Icon className="size-5" />
                  </span>
                  {comingIn && <Badge variant="secondary">{comingIn}</Badge>}
                </div>
                <CardTitle>{title}</CardTitle>
                <CardDescription>{description}</CardDescription>
              </CardHeader>
            </Card>
          )
          return to ? (
            <Link key={title} to={to} className="rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
              {content}
            </Link>
          ) : (
            <div key={title}>{content}</div>
          )
        })}
      </div>
    </div>
  )
}
