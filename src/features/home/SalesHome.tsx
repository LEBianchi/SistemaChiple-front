import { useState } from 'react'
import { AlertTriangleIcon, ChevronRightIcon, CloudUploadIcon, ShoppingCartIcon } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '@/auth/auth-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CatalogSearch } from '@/features/sales/CatalogSearch'
import { useOrderQueue } from '@/features/sales/offline/order-queue'
import { cn } from '@/lib/utils'

const today = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })

export function SalesHome() {
  const { user, offlineSession } = useAuth()
  const firstName = user?.fullName.split(' ')[0] ?? ''
  const [todayLabel] = useState(() => today.format(new Date()))
  const queue = useOrderQueue(user?.id)
  const review = queue.filter((i) => i.status === 'conflict' || i.status === 'rejected').length

  return (
    <div className="grid gap-5">
      <div>
        <p className="text-sm text-muted-foreground first-letter:uppercase">{todayLabel}</p>
        <h1 className="text-2xl font-bold">¡Buenas, {firstName}!</h1>
        {offlineSession && <Badge variant="warning" className="mt-2">Trabajando sin conexión</Badge>}
      </div>

      {/* Acción principal, al alcance del pulgar */}
      <Button size="xl" className="w-full" asChild>
        <Link to="/preventa/pedido">
          <ShoppingCartIcon /> Nuevo pedido
        </Link>
      </Button>

      {queue.length > 0 && (
        <Link
          to="/preventa/pedidos"
          className={cn(
            'flex items-center gap-3 rounded-xl border p-4 shadow-xs',
            review > 0 ? 'border-destructive/40 bg-destructive/5' : 'border-warning bg-warning/15',
          )}
        >
          {review > 0 ? <AlertTriangleIcon className="size-6 text-destructive" /> : <CloudUploadIcon className="size-6" />}
          <span className="flex-1">
            <span className="block font-semibold">
              {review > 0
                ? `${review} ${review === 1 ? 'pedido para revisar' : 'pedidos para revisar'}`
                : `${queue.length} ${queue.length === 1 ? 'pedido sin enviar' : 'pedidos sin enviar'}`}
            </span>
            <span className="block text-sm text-muted-foreground">
              {review > 0 ? 'Cambió el precio o el stock mientras estabas sin señal.' : 'Se envían solos cuando haya señal.'}
            </span>
          </span>
          <ChevronRightIcon className="size-5 text-muted-foreground" />
        </Link>
      )}

      <CatalogSearch />
    </div>
  )
}
