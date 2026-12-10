import type { BusinessInfoDto, OrderDto } from '@/api/types'
import { formatMoney } from '@/lib/utils'
import { buildDeliveryNotePdf, deliveryNoteFileName } from './pdf'

export type ShareResult = 'shared' | 'cancelled' | 'downloaded'

export const shareText = (order: OrderDto, business: BusinessInfoDto) =>
  `${business.name} · Remito ${order.deliveryNote?.number ?? ''} · ${order.deliveryNote?.customerName ?? order.customerName} · Total ${formatMoney(order.total)}`

/**
 * Celular: abre el menú "Compartir" del sistema con el PDF adjunto (ahí aparece WhatsApp y el preventista
 * elige el contacto). Si el navegador no puede compartir archivos (ej. PC), descarga el PDF y abre
 * WhatsApp Web con el texto, para adjuntarlo a mano.
 */
export async function shareDeliveryNote(order: OrderDto, business: BusinessInfoDto): Promise<ShareResult> {
  const blob = await buildDeliveryNotePdf(order, business)
  const file = new File([blob], deliveryNoteFileName(order), { type: 'application/pdf' })
  const text = shareText(order, business)

  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `Remito ${order.deliveryNote?.number ?? ''}`, text })
      return 'shared'
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
      throw error
    }
  }

  downloadBlob(blob, file.name)
  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
  return 'downloaded'
}

export async function downloadDeliveryNote(order: OrderDto, business: BusinessInfoDto) {
  downloadBlob(await buildDeliveryNotePdf(order, business), deliveryNoteFileName(order))
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
