import { ArrowLeftIcon, PrinterIcon } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { isApiError } from '@/api/errors'
import { ErrorCard, LoadingCard } from '@/components/layout/PageStates'
import { Button } from '@/components/ui/button'
import { DeliveryNoteView } from '@/features/orders/DeliveryNoteView'
import { useMyOrder } from '@/features/orders/api'
import { ORDER_PATHS } from './order-paths'

/** Remito de un pedido propio, en el celular. */
export function SalesOrderDetailPage() {
  const { id = '' } = useParams()
  const order = useMyOrder(id)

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
                ? 'Sin señal: el remito se ve cuando vuelva.'
                : 'No se pudo cargar el pedido.'
          }
          onRetry={() => void order.refetch()}
        />
      ) : (
        <>
          <DeliveryNoteView order={order.data} compact />
          <Button variant="outline" size="lg" disabled title="Llega en la Fase 6">
            <PrinterIcon /> Imprimir / WhatsApp (Fase 6)
          </Button>
        </>
      )}
    </div>
  )
}
