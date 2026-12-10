import { ArrowLeftIcon, WifiOffIcon } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { isApiError } from '@/api/errors'
import { ErrorCard, LoadingCard } from '@/components/layout/PageStates'
import { Button } from '@/components/ui/button'
import { DeliveryNoteView } from '@/features/orders/DeliveryNoteView'
import { DeliveryNoteActions } from '@/features/orders/print/DeliveryNoteActions'
import { formatDateTime } from '@/lib/utils'
import { useCachedOrder } from './offline/offline-cache'
import { ORDER_PATHS } from './order-paths'

/** Remito de un pedido propio, en el celular: imprimir en la impresora WiFi o mandarlo por WhatsApp. */
export function SalesOrderDetailPage() {
  const { id = '' } = useParams()
  const order = useCachedOrder(id)

  return (
    <div className="grid gap-4">
      <Button variant="ghost" className="justify-self-start" asChild>
        <Link to={ORDER_PATHS.mobile.list}>
          <ArrowLeftIcon /> Mis pedidos
        </Link>
      </Button>
      {order.isPending ? (
        <LoadingCard rows={6} />
      ) : order.isError ? (
        <ErrorCard
          message={
            isApiError(order.error) && order.error.status === 404
              ? 'No encontramos ese pedido.'
              : isApiError(order.error) && order.error.isNetworkError
                ? 'Sin señal y este remito no está guardado en el celular. Se ve cuando vuelva la señal.'
                : 'No se pudo cargar el pedido.'
          }
          onRetry={() => void order.refetch()}
        />
      ) : (
        <>
          {order.data.fromCache && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <WifiOffIcon className="size-4" /> Sin señal: remito guardado el {formatDateTime(order.data.savedAt)}.
            </p>
          )}
          <DeliveryNoteActions order={order.data.data} variant="mobile" />
          <DeliveryNoteView order={order.data.data} compact />
        </>
      )}
    </div>
  )
}
