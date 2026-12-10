import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { useAuth } from '@/auth/auth-context'
import { cacheOrder } from './offline-cache'
import { onOrderSynced, syncPendingOrders, useOrderQueue } from './order-queue'

const RETRY_EVERY_MS = 30_000

/**
 * Sincronización automática de la cola de pedidos (sin UI). Envía los pendientes al abrir la app,
 * al volver la señal, al volver a la pestaña y cada 30 s mientras quede algo sin enviar.
 */
export function OrderSyncAgent({ reviewPath }: { reviewPath: string }) {
  const { user, hasRole } = useAuth()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const userId = user?.id
  const canSell = hasRole('Admin', 'Salesperson')
  const queue = useOrderQueue(userId)
  const hasPending = queue.some((i) => i.status === 'pending' || i.status === 'sending')
  const runRef = useRef<() => void>(() => undefined)

  // Cada pedido confirmado cambia stock, pedidos y remitos.
  useEffect(
    () =>
      onOrderSynced(({ order, background }) => {
        void cacheOrder(order) // el remito queda en el celular para reimprimir sin señal
        void queryClient.invalidateQueries({ queryKey: ['orders'] })
        void queryClient.invalidateQueries({ queryKey: ['sales'] })
        void queryClient.invalidateQueries({ queryKey: ['products'] })
        void queryClient.invalidateQueries({ queryKey: ['stock'] })
        if (background)
          toast.success(`Pedido enviado: ${order.deliveryNote?.number ?? ''} · ${order.customerName}`)
      }),
    [queryClient],
  )

  // Al abrir, al volver la señal y al volver a la app. (No al encolar: de eso se encarga la pantalla del pedido.)
  useEffect(() => {
    if (!userId || !canSell) return
    const run = () => {
      if (!navigator.onLine) return
      void syncPendingOrders(userId).then((summary) => {
        if (summary.needsReview > 0)
          toast.warning(
            summary.needsReview === 1
              ? 'Un pedido no se pudo confirmar: cambió el precio o el stock. Revisalo.'
              : `${summary.needsReview} pedidos no se pudieron confirmar. Revisalos.`,
            { action: { label: 'Ver', onClick: () => void navigate(reviewPath) } },
          )
      })
    }
    runRef.current = run
    run()
    const onVisible = () => {
      if (document.visibilityState === 'visible') run()
    }
    window.addEventListener('online', run)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('online', run)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [userId, canSell, reviewPath, navigate])

  // Reintento periódico mientras quede algo sin enviar.
  useEffect(() => {
    if (!hasPending) return
    const timer = window.setInterval(() => runRef.current(), RETRY_EVERY_MS)
    return () => window.clearInterval(timer)
  }, [hasPending])

  return null
}
