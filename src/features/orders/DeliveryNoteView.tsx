import { BanIcon } from 'lucide-react'
import { PAYMENT_CONDITION_LABELS, type OrderDto } from '@/api/types'
import { cn, formatDateTime, formatMoney, formatNumber } from '@/lib/utils'

/**
 * Remito valorizado en pantalla (la impresión A4 / ticket 80 mm y el PDF para WhatsApp llegan en la Fase 6).
 * Los datos del cliente y del preventista son los del momento de la emisión (snapshot).
 */
export function DeliveryNoteView({ order, compact = false }: { order: OrderDto; compact?: boolean }) {
  const note = order.deliveryNote
  const voided = note?.isVoided ?? order.status === 'Cancelled'

  return (
    <article
      aria-label={note ? `Remito ${note.number}` : 'Pedido'}
      className={cn('relative overflow-hidden rounded-xl border bg-card shadow-xs', compact ? 'p-4' : 'p-6')}
    >
      {voided && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex items-center justify-center text-6xl font-black tracking-widest text-destructive/15 select-none sm:text-8xl"
          style={{ transform: 'rotate(-18deg)' }}
        >
          ANULADO
        </div>
      )}

      <header className="flex flex-wrap items-start justify-between gap-3 border-b pb-4">
        <div>
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Remito valorizado</p>
          <p className="text-2xl font-bold tabular-nums">{note?.number ?? 'Sin número'}</p>
          <p className="text-xs text-muted-foreground">Documento no válido como factura</p>
        </div>
        <div className="text-sm sm:text-right">
          <p className="font-medium">{formatDateTime(note?.issuedAt ?? order.confirmedAt)}</p>
          <p className="text-muted-foreground">{PAYMENT_CONDITION_LABELS[order.paymentCondition]}</p>
        </div>
      </header>

      <section className="grid gap-1 border-b py-4 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs text-muted-foreground">Cliente</p>
          <p className="font-semibold">{note?.customerName ?? order.customerName}</p>
          <p className="text-muted-foreground">
            {[note?.customerCode ?? order.customerCode, note?.customerTaxId && `CUIT ${note.customerTaxId}`, note?.customerAddress]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <div className="sm:text-right">
          <p className="text-xs text-muted-foreground">Preventista</p>
          <p className="font-medium">{note?.salespersonName ?? order.salespersonName}</p>
        </div>
      </section>

      <table className="w-full text-sm">
        <caption className="sr-only">Detalle del remito</caption>
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="py-2 pr-2 text-right font-medium">Cant.</th>
            <th className="py-2 pr-2 font-medium">Producto</th>
            <th className={cn('py-2 pr-2 text-right font-medium', compact && 'hidden sm:table-cell')}>Precio</th>
            <th className="py-2 text-right font-medium">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {order.lines.map((l) => (
            <tr key={l.id} className="border-b align-top last:border-0">
              <td className="py-2 pr-2 text-right font-semibold tabular-nums">{formatNumber(l.quantity)}</td>
              <td className="py-2 pr-2">
                <p className="leading-tight font-medium">{l.productName}</p>
                <p className="text-xs text-muted-foreground">
                  {l.productCode} · {l.presentationName} x {l.unitsPerPresentation}
                  {compact && <span className="sm:hidden"> · {formatMoney(l.unitPrice)} c/u</span>}
                </p>
              </td>
              <td className={cn('py-2 pr-2 text-right tabular-nums', compact && 'hidden sm:table-cell')}>{formatMoney(l.unitPrice)}</td>
              <td className="py-2 text-right tabular-nums">{formatMoney(l.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <footer className="mt-2 flex items-end justify-between gap-3 border-t pt-4">
        <p className="text-sm text-muted-foreground">
          {formatNumber(order.totalQuantity)} {order.totalQuantity === 1 ? 'bulto' : 'bultos'}
        </p>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">Total</p>
          <p className="text-2xl font-bold tabular-nums">{formatMoney(order.total)}</p>
        </div>
      </footer>

      {order.notes && (
        <p className="mt-4 rounded-md bg-muted/60 p-3 text-sm">
          <span className="font-medium">Observaciones: </span>
          {order.notes}
        </p>
      )}

      {voided && (
        <p className="mt-4 flex items-start gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
          <BanIcon className="mt-0.5 size-4 shrink-0" />
          <span>
            Anulado {formatDateTime(note?.voidedAt ?? order.cancelledAt)}
            {order.cancelledByName && ` por ${order.cancelledByName}`}. Motivo: {note?.voidReason ?? order.cancellationReason}
          </span>
        </p>
      )}
    </article>
  )
}
