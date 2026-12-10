import type { OrderConflictIssue, PaymentCondition, PlaceOrderRequest, SalesCatalogItemDto } from '@/api/types'
import { formatBulks, formatMoney } from '@/lib/utils'

/** Renglón del pedido: guarda lo que el preventista VIO (nombre, precio) para poder mostrarlo sin señal. */
export interface CartLine {
  productId: string
  presentationId: string
  code: string
  name: string
  presentationName: string
  unitsPerBulk: number
  /** Precio que vio el preventista (se manda como expectedUnitPrice). */
  unitPrice: number
  quantity: number
}

export interface CustomerRef {
  id: string
  code: string
  businessName: string
}

/** El pedido en armado (o en revisión después de un conflicto). */
export interface OrderDraft {
  /** UUID v7 fijo para todo el armado: reintentos y reenvíos no duplican la venta. */
  orderId: string
  customer: CustomerRef | null
  paymentCondition: PaymentCondition
  notes: string
  lines: CartLine[]
  /** Hora del celular al empezar a armarlo. */
  startedAt: string
}

export const MAX_QUANTITY = 10_000

export function lineFromProduct(p: SalesCatalogItemDto, quantity = 1): CartLine {
  return {
    productId: p.id,
    presentationId: p.presentationId,
    code: p.code,
    name: p.name,
    presentationName: p.presentationName,
    unitsPerBulk: p.unitsPerBulk,
    unitPrice: p.price,
    quantity,
  }
}

/** Agrega (o suma) un producto. Mismo producto = mismo renglón. */
export function addToCart(lines: CartLine[], product: SalesCatalogItemDto, quantity = 1): CartLine[] {
  const existing = lines.find((l) => l.presentationId === product.presentationId)
  if (existing)
    return lines.map((l) => (l === existing ? { ...l, quantity: Math.min(l.quantity + quantity, MAX_QUANTITY) } : l))
  return [...lines, lineFromProduct(product, quantity)]
}

export function setQuantity(lines: CartLine[], presentationId: string, quantity: number): CartLine[] {
  if (!Number.isFinite(quantity) || quantity <= 0) return lines.filter((l) => l.presentationId !== presentationId)
  return lines.map((l) => (l.presentationId === presentationId ? { ...l, quantity: Math.min(Math.floor(quantity), MAX_QUANTITY) } : l))
}

const round2 = (n: number) => Math.round(n * 100) / 100
export const lineSubtotal = (l: CartLine) => round2(l.unitPrice * l.quantity)
export const cartTotal = (lines: CartLine[]) => round2(lines.reduce((acc, l) => acc + lineSubtotal(l), 0))
export const cartBulks = (lines: CartLine[]) => lines.reduce((acc, l) => acc + l.quantity, 0)

export function toPlaceOrderRequest(draft: {
  orderId: string
  customer: CustomerRef
  paymentCondition: PaymentCondition
  notes: string | null
  lines: CartLine[]
  orderedAt: string
  takenOffline: boolean
}): PlaceOrderRequest {
  return {
    id: draft.orderId,
    customerId: draft.customer.id,
    paymentCondition: draft.paymentCondition,
    orderedAt: draft.orderedAt,
    notes: draft.notes?.trim() || null,
    takenOffline: draft.takenOffline,
    lines: draft.lines.map((l) => ({
      productId: l.productId,
      presentationId: l.presentationId,
      quantity: l.quantity,
      expectedUnitPrice: l.unitPrice,
    })),
  }
}

/**
 * Aplica lo que respondió el servidor a los renglones (el servidor tiene la última palabra):
 * - sin stock suficiente => se baja a lo que hay (o se quita si no queda nada),
 * - cambió el precio => se toma el precio nuevo,
 * - producto no disponible => se quita.
 * Devuelve los renglones ajustados y una explicación por cada cambio, para que el preventista
 * revise el pedido (y el nuevo total) ANTES de volver a confirmarlo.
 */
export function applyConflictIssues(lines: CartLine[], issues: OrderConflictIssue[]): { lines: CartLine[]; notices: string[] } {
  const notices: string[] = []
  const next: (CartLine | null)[] = lines.map((l) => ({ ...l }))

  for (const issue of issues) {
    const line = next[issue.lineIndex]
    if (!line) continue
    const name = line.name
    switch (issue.reason) {
      case 'product_unavailable':
        next[issue.lineIndex] = null
        notices.push(`${name} ya no se vende: se quitó del pedido.`)
        break
      case 'price_changed':
        if (issue.currentUnitPrice !== null) {
          notices.push(`${name} cambió de precio: antes ${formatMoney(line.unitPrice)}, ahora ${formatMoney(issue.currentUnitPrice)}.`)
          line.unitPrice = issue.currentUnitPrice
        }
        break
      case 'insufficient_stock': {
        const available = Math.max(issue.availableQuantity ?? 0, 0)
        if (available <= 0) {
          next[issue.lineIndex] = null
          notices.push(`${name} se quedó sin stock: se quitó del pedido.`)
        } else if (available < line.quantity) {
          notices.push(`${name}: pediste ${formatBulks(line.quantity)} y quedan ${formatBulks(available)}. Se ajustó a ${formatBulks(available)}.`)
          line.quantity = available
        }
        break
      }
    }
  }

  return { lines: next.filter((l): l is CartLine => l !== null), notices }
}
