import type { SyntheticEvent } from 'react'
import { PAYMENT_CONDITION_LABELS, type BusinessInfoDto, type OrderDto, type PrintFormat } from '@/api/types'
import { formatDateTime, formatMoney, formatNumber } from '@/lib/utils'

/**
 * Remito para IMPRIMIR (papel): blanco y negro, sin nada de la app alrededor.
 * - a4: hoja completa con encabezado de la distribuidora, datos del cliente y firma de recepción.
 * - ticket: angosto (72 mm útiles) para impresoras térmicas de 80 mm.
 */
export function PrintableDeliveryNote({ order, business, format }: { order: OrderDto; business: BusinessInfoDto; format: PrintFormat }) {
  const note = order.deliveryNote
  const voided = note?.isVoided ?? order.status === 'Cancelled'
  const number = note?.number ?? 'Sin número'
  const customerName = note?.customerName ?? order.customerName
  const customerCode = note?.customerCode ?? order.customerCode
  const ticket = format === 'ticket'

  const businessLines = [
    business.legalName,
    [business.taxId && `CUIT ${business.taxId}`, business.taxCondition].filter(Boolean).join(' · '),
    business.address,
    [business.phone && `Tel. ${business.phone}`, business.email].filter(Boolean).join(' · '),
  ].filter(Boolean)

  if (ticket)
    return (
      <div data-format="ticket" className="relative w-[72mm] font-mono text-[11px] leading-snug text-black">
        <div className="text-center">
          {business.logoUrl && <img src={business.logoUrl} alt="" onError={hideBroken} className="mx-auto mb-1 h-12 w-12 object-contain" />}
          <p className="text-[13px] font-bold">{business.name}</p>
          {businessLines.map((l) => (
            <p key={l}>{l}</p>
          ))}
        </div>
        <Divider />
        <p className="text-center text-[13px] font-bold">REMITO {number}</p>
        <p className="text-center">Documento no válido como factura</p>
        {voided && <p className="my-1 border border-black text-center font-bold">*** ANULADO ***</p>}
        <Divider />
        <p>Fecha: {formatDateTime(note?.issuedAt ?? order.confirmedAt)}</p>
        <p>
          Cliente: {customerName} ({customerCode})
        </p>
        {note?.customerTaxId && <p>CUIT: {note.customerTaxId}</p>}
        {note?.customerAddress && <p>Dir.: {note.customerAddress}</p>}
        <p>Vendedor: {note?.salespersonName ?? order.salespersonName}</p>
        <p>Condición: {PAYMENT_CONDITION_LABELS[order.paymentCondition]}</p>
        <Divider />
        {order.lines.map((l) => (
          <div key={l.id} className="mb-1">
            <p className="font-bold">{l.productName}</p>
            <p className="flex justify-between">
              <span>
                {formatNumber(l.quantity)} x {formatMoney(l.unitPrice)}
              </span>
              <span>{formatMoney(l.subtotal)}</span>
            </p>
          </div>
        ))}
        <Divider />
        <p className="flex justify-between text-[14px] font-bold">
          <span>TOTAL</span>
          <span>{formatMoney(order.total)}</span>
        </p>
        <p>
          {formatNumber(order.totalQuantity)} {order.totalQuantity === 1 ? 'bulto' : 'bultos'}
        </p>
        {order.notes && <p className="mt-1">Obs.: {order.notes}</p>}
        {voided && <p className="mt-1">Anulado: {note?.voidReason ?? order.cancellationReason}</p>}
        <p className="mt-6 text-center">______________________</p>
        <p className="text-center">Firma y aclaración</p>
        {business.footer && <p className="mt-2 text-center">{business.footer}</p>}
      </div>
    )

  return (
    <div data-format="a4" className="relative text-[11pt] leading-snug text-black">
      {voided && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex items-center justify-center text-[96pt] font-black tracking-widest text-black/10"
          style={{ transform: 'rotate(-30deg)' }}
        >
          ANULADO
        </div>
      )}
      <header className="flex items-start justify-between gap-6 border-b-2 border-black pb-3">
        <div className="flex items-start gap-3">
          {business.logoUrl && <img src={business.logoUrl} alt="" onError={hideBroken} className="h-16 w-16 object-contain" />}
          <div>
            <p className="text-[16pt] font-bold">{business.name}</p>
            {businessLines.map((l) => (
              <p key={l} className="text-[9pt]">
                {l}
              </p>
            ))}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[18pt] font-bold tracking-wide">REMITO</p>
          <p className="text-[13pt] font-bold">{number}</p>
          <p className="text-[9pt]">Fecha: {formatDateTime(note?.issuedAt ?? order.confirmedAt)}</p>
          <p className="text-[8pt]">Documento no válido como factura</p>
        </div>
      </header>

      <section className="grid grid-cols-2 gap-4 border-b border-black py-3 text-[10pt]">
        <div>
          <p>
            <b>Cliente:</b> {customerName} ({customerCode})
          </p>
          {note?.customerTaxId && (
            <p>
              <b>CUIT:</b> {note.customerTaxId}
            </p>
          )}
          {note?.customerAddress && (
            <p>
              <b>Dirección:</b> {note.customerAddress}
            </p>
          )}
        </div>
        <div className="text-right">
          <p>
            <b>Vendedor:</b> {note?.salespersonName ?? order.salespersonName}
          </p>
          <p>
            <b>Condición de venta:</b> {PAYMENT_CONDITION_LABELS[order.paymentCondition]}
          </p>
        </div>
      </section>

      <table className="mt-2 w-full border-collapse text-[10pt]">
        <thead>
          <tr className="border-b border-black text-left">
            <th className="py-1 pr-2 text-right">Cant.</th>
            <th className="py-1 pr-2">Código</th>
            <th className="py-1 pr-2">Descripción</th>
            <th className="py-1 pr-2 text-right">P. unitario</th>
            <th className="py-1 text-right">Subtotal</th>
          </tr>
        </thead>
        <tbody>
          {order.lines.map((l) => (
            <tr key={l.id} className="border-b border-black/30 align-top" style={{ breakInside: 'avoid' }}>
              <td className="py-1 pr-2 text-right">{formatNumber(l.quantity)}</td>
              <td className="py-1 pr-2">{l.productCode}</td>
              <td className="py-1 pr-2">
                {l.productName} <span className="text-[8pt]">({l.presentationName} x {l.unitsPerPresentation})</span>
              </td>
              <td className="py-1 pr-2 text-right">{formatMoney(l.unitPrice)}</td>
              <td className="py-1 text-right">{formatMoney(l.subtotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-3 flex items-end justify-between" style={{ breakInside: 'avoid' }}>
        <p className="text-[10pt]">
          {formatNumber(order.totalQuantity)} {order.totalQuantity === 1 ? 'bulto' : 'bultos'}
        </p>
        <p className="text-[14pt] font-bold">TOTAL {formatMoney(order.total)}</p>
      </div>

      {order.notes && (
        <p className="mt-3 text-[10pt]">
          <b>Observaciones:</b> {order.notes}
        </p>
      )}
      {voided && (
        <p className="mt-3 border border-black p-2 text-[10pt] font-bold">
          ANULADO {formatDateTime(note?.voidedAt ?? order.cancelledAt)}. Motivo: {note?.voidReason ?? order.cancellationReason}
        </p>
      )}

      <div className="mt-16 grid grid-cols-2 gap-12 text-center text-[9pt]" style={{ breakInside: 'avoid' }}>
        <p className="border-t border-black pt-1">Recibí conforme (firma)</p>
        <p className="border-t border-black pt-1">Aclaración y DNI</p>
      </div>
      {business.footer && <p className="mt-6 text-center text-[9pt]">{business.footer}</p>}
    </div>
  )
}

/** Si el logo no carga, no se imprime el ícono de imagen rota. */
const hideBroken = (e: SyntheticEvent<HTMLImageElement>) => {
  e.currentTarget.style.display = 'none'
}

function Divider() {
  return <p className="my-1 overflow-hidden whitespace-nowrap">{'-'.repeat(48)}</p>
}
