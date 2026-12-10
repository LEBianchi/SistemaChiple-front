import { useState } from 'react'
import { ChevronRightIcon, ClipboardListIcon, PlusIcon, WifiOffIcon } from 'lucide-react'
import { Link } from 'react-router'
import { ORDER_STATUS_LABELS } from '@/api/types'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Pagination } from '@/components/ui/pagination'
import { Skeleton } from '@/components/ui/skeleton'
import { useMyOrders } from '@/features/orders/api'
import { useOnlineStatus } from '@/lib/use-online-status'
import { cn, formatDateTime, formatMoney, formatNumber } from '@/lib/utils'
import { ORDER_PATHS } from './order-paths'
import { PendingOrders } from './PendingOrders'

/** Preventa: lo que falta enviar (en el celular) + lo que ya confirmó el servidor. */
export function MyOrdersPage() {
  const online = useOnlineStatus()
  const [page, setPage] = useState(1)
  const orders = useMyOrders(page)

  return (
    <div className="grid gap-5">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Mis pedidos</h1>
        <Button asChild>
          <Link to="/preventa/pedido">
            <PlusIcon /> Nuevo
          </Link>
        </Button>
      </div>

      <PendingOrders reviewPath={ORDER_PATHS.mobile.review} />

      <section aria-label="Pedidos enviados" className="grid gap-2">
        <h2 className="font-semibold">Enviados</h2>
        {orders.fetchStatus === 'paused' && !orders.data ? (
          <p className="flex items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            <WifiOffIcon className="size-4" /> Sin señal: los pedidos enviados se ven cuando vuelva.
          </p>
        ) : orders.isPending ? (
          <div className="grid gap-2">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-xl" />
            ))}
          </div>
        ) : orders.isError ? (
          <p className="flex items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            {!online && <WifiOffIcon className="size-4" />}
            {online ? 'No se pudieron cargar los pedidos.' : 'Sin señal: los pedidos enviados se ven cuando vuelva.'}
          </p>
        ) : orders.data.items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center text-muted-foreground">
            <ClipboardListIcon className="size-8" />
            Todavía no tomaste pedidos.
          </div>
        ) : (
          <>
            <ul className={cn('grid gap-2', orders.isPlaceholderData && 'opacity-60')}>
              {orders.data.items.map((o) => (
                <li key={o.id}>
                  <Link
                    to={ORDER_PATHS.mobile.order(o.id)}
                    className="flex items-center gap-3 rounded-xl border bg-card p-3 shadow-xs transition-colors hover:bg-accent"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{o.customerName}</p>
                      <p className="text-xs text-muted-foreground">
                        {o.deliveryNoteNumber} · {formatDateTime(o.confirmedAt)} · {formatNumber(o.totalQuantity)} bultos
                      </p>
                      {o.status === 'Cancelled' && (
                        <Badge variant="destructive" className="mt-1">
                          {ORDER_STATUS_LABELS[o.status]}
                        </Badge>
                      )}
                    </div>
                    <p className={cn('font-semibold tabular-nums', o.status === 'Cancelled' && 'text-muted-foreground line-through')}>
                      {formatMoney(o.total)}
                    </p>
                    <ChevronRightIcon className="size-5 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
            <Pagination page={page} pageSize={orders.data.pageSize} total={orders.data.total} onPageChange={setPage} />
          </>
        )}
      </section>
    </div>
  )
}
