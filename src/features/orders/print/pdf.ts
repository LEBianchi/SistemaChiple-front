import type { jsPDF } from 'jspdf'
import { PAYMENT_CONDITION_LABELS, type BusinessInfoDto, type OrderDto } from '@/api/types'
import { formatDateTime, formatMoney, formatNumber } from '@/lib/utils'

/**
 * PDF A4 del remito (para mandar por WhatsApp o descargar). Se arma en el navegador, sin servidor:
 * funciona sin señal con el remito guardado. jsPDF se carga recién la primera vez que se usa.
 * Fuente Helvetica estándar (Latin-1): tildes y ñ OK.
 */
export async function buildDeliveryNoteDoc(order: OrderDto, business: BusinessInfoDto): Promise<jsPDF> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const note = order.deliveryNote
  const number = note?.number ?? 'Sin número'
  const voided = note?.isVoided ?? order.status === 'Cancelled'
  const left = 14
  const right = 196
  let y = 16

  // ---- Encabezado: distribuidora (izq.) y remito (der.)
  const logo = business.logoUrl ? await loadImage(business.logoUrl) : null
  let textLeft = left
  if (logo) {
    try {
      doc.addImage(logo.dataUrl, logo.format, left, y - 4, 18, 18)
      textLeft = left + 22
    } catch {
      // Logo inválido: el remito sale igual, sin logo.
    }
  }
  doc.setFont('helvetica', 'bold').setFontSize(15).text(business.name, textLeft, y)
  doc.setFont('helvetica', 'normal').setFontSize(8.5)
  const businessLines = [
    business.legalName,
    [business.taxId && `CUIT ${business.taxId}`, business.taxCondition].filter(Boolean).join(' · '),
    business.address,
    [business.phone && `Tel. ${business.phone}`, business.email].filter(Boolean).join(' · '),
  ].filter((l): l is string => !!l)
  businessLines.forEach((line, i) => doc.text(line, textLeft, y + 5 + i * 4))

  doc.setFont('helvetica', 'bold').setFontSize(18).text('REMITO', right, y, { align: 'right' })
  doc.setFontSize(12).text(number, right, y + 6, { align: 'right' })
  doc.setFont('helvetica', 'normal').setFontSize(9).text(`Fecha: ${formatDateTime(note?.issuedAt ?? order.confirmedAt)}`, right, y + 11, { align: 'right' })
  doc.setFontSize(7.5).text('Documento no válido como factura', right, y + 15, { align: 'right' })

  y = Math.max(y + 20, y + 7 + businessLines.length * 4)
  doc.setLineWidth(0.6).line(left, y, right, y)

  // ---- Cliente y condiciones
  y += 6
  doc.setFontSize(10)
  const labeled = (label: string, value: string, x: number, yy: number, align: 'left' | 'right' = 'left') => {
    if (align === 'right') {
      doc.setFont('helvetica', 'normal').text(value, x, yy, { align: 'right' })
      const w = doc.getTextWidth(value)
      doc.setFont('helvetica', 'bold').text(`${label} `, x - w, yy, { align: 'right' })
    } else {
      doc.setFont('helvetica', 'bold').text(label, x, yy)
      const labelWidth = doc.getTextWidth(`${label} `) // medido con la negrita, antes de cambiar la fuente
      doc.setFont('helvetica', 'normal').text(value, x + labelWidth, yy)
    }
  }
  labeled('Cliente:', `${note?.customerName ?? order.customerName} (${note?.customerCode ?? order.customerCode})`, left, y)
  labeled('Vendedor:', note?.salespersonName ?? order.salespersonName, right, y, 'right')
  y += 5
  labeled('Condición de venta:', PAYMENT_CONDITION_LABELS[order.paymentCondition], right, y, 'right')
  if (note?.customerTaxId) labeled('CUIT:', note.customerTaxId, left, y)
  if (note?.customerAddress) {
    y += 5
    labeled('Dirección:', note.customerAddress, left, y)
  }
  y += 3
  doc.setLineWidth(0.2).line(left, y, right, y)

  // ---- Detalle
  autoTable(doc, {
    startY: y + 2,
    margin: { left, right: 210 - right },
    head: [['Cant.', 'Código', 'Descripción', 'P. unitario', 'Subtotal']],
    body: order.lines.map((l) => [
      formatNumber(l.quantity),
      l.productCode,
      `${l.productName} (${l.presentationName} x ${l.unitsPerPresentation})`,
      formatMoney(l.unitPrice),
      formatMoney(l.subtotal),
    ]),
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 1.6, textColor: 20 },
    headStyles: { fillColor: [235, 235, 235], textColor: 20, fontStyle: 'bold' },
    columnStyles: {
      0: { halign: 'right', cellWidth: 14 },
      1: { cellWidth: 22 },
      3: { halign: 'right', cellWidth: 28 },
      4: { halign: 'right', cellWidth: 30 },
    },
    theme: 'grid',
  })
  y = (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7

  // ---- Totales y cierre
  if (y > 250) {
    doc.addPage()
    y = 20
  }
  doc.setFont('helvetica', 'normal').setFontSize(10)
  doc.text(`${formatNumber(order.totalQuantity)} ${order.totalQuantity === 1 ? 'bulto' : 'bultos'}`, left, y)
  doc.setFont('helvetica', 'bold').setFontSize(14).text(`TOTAL ${formatMoney(order.total)}`, right, y, { align: 'right' })
  y += 8

  doc.setFontSize(10)
  if (order.notes) {
    doc.setFont('helvetica', 'bold').text('Observaciones:', left, y)
    const lines = doc.setFont('helvetica', 'normal').splitTextToSize(order.notes, right - left - 30) as string[]
    doc.text(lines, left + 29, y)
    y += lines.length * 5 + 2
  }
  if (voided) {
    doc.setFont('helvetica', 'bold').setTextColor(180, 0, 0)
    doc.text(`ANULADO ${formatDateTime(note?.voidedAt ?? order.cancelledAt)}. Motivo: ${note?.voidReason ?? order.cancellationReason ?? ''}`, left, y)
    doc.setTextColor(20)
    y += 6
  }

  y = Math.max(y + 18, 240)
  doc.setLineWidth(0.2).line(left + 5, y, left + 75, y).line(right - 75, y, right - 5, y)
  doc.setFont('helvetica', 'normal').setFontSize(8.5)
  doc.text('Recibí conforme (firma)', left + 40, y + 4, { align: 'center' })
  doc.text('Aclaración y DNI', right - 40, y + 4, { align: 'center' })
  if (business.footer) doc.text(business.footer, 105, 287, { align: 'center' })

  // ---- Marca de agua de anulado en todas las páginas
  if (voided) {
    const pages = doc.getNumberOfPages()
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i)
      doc.setFont('helvetica', 'bold').setFontSize(90).setTextColor(230, 160, 160)
      doc.text('ANULADO', 40, 200, { angle: 35 })
      doc.setTextColor(20)
    }
  }

  doc.setProperties({ title: `Remito ${number}`, subject: `Remito ${number} - ${note?.customerName ?? order.customerName}`, creator: business.name })
  return doc
}

export async function buildDeliveryNotePdf(order: OrderDto, business: BusinessInfoDto): Promise<Blob> {
  return (await buildDeliveryNoteDoc(order, business)).output('blob')
}

/** "Remito-0001-00000042.pdf" (sin espacios: algunos celulares los cambian al compartir). */
export const deliveryNoteFileName = (order: OrderDto) =>
  `Remito-${(order.deliveryNote?.number ?? order.id).replace(/^R\s*/, '').replace(/\s+/g, '-')}.pdf`

/** Logo como data URL (PNG o JPG). Si no carga o es otro formato, el PDF sale sin logo. */
async function loadImage(url: string): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG' } | null> {
  try {
    const response = await fetch(url, { mode: 'cors' })
    if (!response.ok) return null
    const blob = await response.blob()
    const format = blob.type === 'image/png' ? 'PNG' : blob.type === 'image/jpeg' ? 'JPEG' : null
    if (!format) return null
    const dataUrl = await new Promise<string | null>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null)
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(blob)
    })
    return dataUrl ? { dataUrl, format } : null
  } catch {
    return null
  }
}
