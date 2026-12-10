import { useState, type ReactNode } from 'react'
import { ArrowLeftIcon, BanIcon, PrinterIcon, WifiOffIcon } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { getErrorMessage, isApiError } from '@/api/errors'
import { ORDER_STATUS_LABELS } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import { ErrorCard, LoadingCard } from '@/components/layout/PageStates'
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
import { Card } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { formatDateTime, formatMoney } from '@/lib/utils'
import { useCancelOrder, useOrder } from './api'
import { DeliveryNoteView } from './DeliveryNoteView'

export function OrderDetailPage() {
  const { id = '' } = useParams()
  const { hasRole } = useAuth()
  const order = useOrder(id)

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <Button variant="ghost" className="justify-self-start" asChild>
        <Link to="/admin/pedidos">
          <ArrowLeftIcon /> Pedidos
        </Link>
      </Button>

      {order.isPending ? (
        <LoadingCard rows={8} />
      ) : order.isError ? (
        <ErrorCard
          message={isApiError(order.error) && order.error.status === 404 ? 'No encontramos ese pedido.' : 'No se pudo cargar el pedido.'}
          onRetry={() => void order.refetch()}
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold tabular-nums">{order.data.deliveryNote?.number ?? 'Pedido'}</h1>
              <Badge variant={order.data.status === 'Cancelled' ? 'destructive' : 'success'}>{ORDER_STATUS_LABELS[order.data.status]}</Badge>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" disabled title="Llega en la Fase 6">
                <PrinterIcon /> Imprimir / PDF (Fase 6)
              </Button>
              {hasRole('Admin') && order.data.status === 'Confirmed' && (
                <CancelOrderButton id={order.data.id} number={order.data.deliveryNote?.number} total={order.data.total} />
              )}
            </div>
          </div>

          <Card className="grid gap-3 p-4 text-sm sm:grid-cols-3">
            <Info label="Origen">
              {order.data.source === 'OfflineSync' ? (
                <span className="inline-flex items-center gap-1">
                  <WifiOffIcon className="size-4" /> Celular, tomado sin señal
                </span>
              ) : (
                'En línea'
              )}
            </Info>
            <Info label="Tomado">{formatDateTime(order.data.orderedAt)}</Info>
            <Info label="Confirmado (stock descontado)">{formatDateTime(order.data.confirmedAt)}</Info>
          </Card>

          <DeliveryNoteView order={order.data} />
        </>
      )}
    </div>
  )
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-medium">{children}</p>
    </div>
  )
}

/** Solo Admin. Devuelve el stock y anula el remito (el número queda usado, no se reutiliza). */
function CancelOrderButton({ id, number, total }: { id: string; number?: string; total: number }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const cancel = useCancelOrder()

  async function submit() {
    if (!reason.trim()) return setError('Indicá el motivo de la anulación.')
    try {
      await cancel.mutateAsync({ id, reason: reason.trim() })
      setOpen(false)
      toast.success(`Remito ${number ?? ''} anulado. El stock volvió al depósito.`)
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }

  return (
    <>
      <Button variant="destructive" onClick={() => (setOpen(true), setError(null))}>
        <BanIcon /> Anular
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Anular el remito {number}?</AlertDialogTitle>
            <AlertDialogDescription>
              Se devuelve el stock al depósito (queda en el kardex) y el remito por {formatMoney(total)} queda anulado. El número no se
              reutiliza. No se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Field label="Motivo" htmlFor="cancel-reason" error={error ?? undefined}>
            <Textarea
              id="cancel-reason"
              value={reason}
              maxLength={250}
              onChange={(e) => (setReason(e.target.value), setError(null))}
              placeholder="Ej: el cliente no lo recibió"
              aria-invalid={!!error}
              aria-describedby={error ? 'cancel-reason-error' : undefined}
              autoFocus
            />
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <Button variant="destructive" onClick={() => void submit()} disabled={cancel.isPending}>
              {cancel.isPending ? 'Anulando…' : 'Anular remito'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
