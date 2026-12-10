import { useState } from 'react'
import { AlertTriangleIcon, CloudUploadIcon, RefreshCwIcon, Trash2Icon, WifiOffIcon } from 'lucide-react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { useAuth } from '@/auth/auth-context'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useOnlineStatus } from '@/lib/use-online-status'
import { cn, formatDateTime, formatMoney, formatNumber } from '@/lib/utils'
import { cartBulks, cartTotal } from './offline/cart'
import { canDiscard, orderQueue, QUEUE_STATUS_LABELS, syncPendingOrders, useOrderQueue, type QueuedOrder } from './offline/order-queue'

const STATUS_BADGE = { pending: 'warning', sending: 'secondary', conflict: 'destructive', rejected: 'destructive' } as const

export function DiscardQueuedOrderButton({ item, onDiscarded, size = 'sm' }: { item: QueuedOrder; onDiscarded?: () => void; size?: 'sm' | 'lg' }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="ghost" size={size} className="text-destructive" onClick={() => setOpen(true)}>
        <Trash2Icon /> Descartar
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Descartar el pedido de {item.customer.businessName}?</AlertDialogTitle>
            <AlertDialogDescription>
              Se borra del celular y no se envía. Total {formatMoney(cartTotal(item.lines))}. No se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={async () => {
                await orderQueue.remove(item.id)
                setOpen(false)
                toast.success('Pedido descartado.')
                onDiscarded?.()
              }}
            >
              Descartar
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

/** Pedidos guardados en este dispositivo que todavía no confirmó el servidor. */
export function PendingOrders({ reviewPath, compact = false }: { reviewPath: (id: string) => string; compact?: boolean }) {
  const { user } = useAuth()
  const online = useOnlineStatus()
  const items = useOrderQueue(user?.id)
  const [syncing, setSyncing] = useState(false)
  if (items.length === 0) return null

  const waiting = items.filter((i) => i.status === 'pending' || i.status === 'sending').length

  async function syncNow() {
    if (!user) return
    setSyncing(true)
    const summary = await syncPendingOrders(user.id)
    setSyncing(false)
    if (summary.offline) toast.info('Todavía no hay conexión con el servidor. Se reintenta solo.')
    else if (summary.synced > 0) toast.success(summary.synced === 1 ? 'Pedido enviado.' : `${summary.synced} pedidos enviados.`)
  }

  return (
    <section aria-label="Pedidos sin enviar" className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-semibold">
          <CloudUploadIcon className="size-5 text-warning-foreground" />
          En este dispositivo ({items.length})
        </h2>
        {waiting > 0 && (
          <Button variant="outline" size="sm" onClick={() => void syncNow()} disabled={!online || syncing}>
            <RefreshCwIcon className={cn(syncing && 'animate-spin')} /> Enviar ahora
          </Button>
        )}
      </div>
      {!online && waiting > 0 && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <WifiOffIcon className="size-4" /> Sin señal. Se envían solos cuando vuelva.
        </p>
      )}
      <ul className="grid gap-2">
        {items.map((item) => {
          const needsReview = item.status === 'conflict' || item.status === 'rejected'
          return (
            <li
              key={item.id}
              className={cn('rounded-xl border bg-card p-3 shadow-xs', needsReview && 'border-destructive/40 bg-destructive/5')}
            >
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{item.customer.businessName}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(item.orderedAt)} · {formatNumber(cartBulks(item.lines))} bultos
                  </p>
                </div>
                <p className="font-semibold tabular-nums">{formatMoney(cartTotal(item.lines))}</p>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Badge variant={STATUS_BADGE[item.status]}>{QUEUE_STATUS_LABELS[item.status]}</Badge>
                {item.status === 'pending' && item.attempts > 0 && (
                  <span className="text-xs text-muted-foreground">
                    {item.attempts} {item.attempts === 1 ? 'intento' : 'intentos'}
                  </span>
                )}
              </div>
              {needsReview && (
                <p className="mt-2 flex items-start gap-1 text-sm text-destructive">
                  <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" />
                  {item.status === 'conflict'
                    ? `${item.issues?.length ?? 0} ${item.issues?.length === 1 ? 'producto cambió' : 'productos cambiaron'} (precio o stock).`
                    : item.error}
                </p>
              )}
              {(needsReview || canDiscard(item, online)) && (
                <div className={cn('mt-2 flex gap-2', compact ? 'justify-end' : 'justify-between')}>
                  {canDiscard(item, online) && <DiscardQueuedOrderButton item={item} />}
                  {needsReview && (
                    <Button size="sm" asChild>
                      <Link to={reviewPath(item.id)}>Revisar y reenviar</Link>
                    </Button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
