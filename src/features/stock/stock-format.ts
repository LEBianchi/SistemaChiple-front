import type { StockCountStatus } from '@/api/types'
import { formatBulks, formatNumber } from '@/lib/utils'

/** Cantidad como la carga la gente: bultos cerrados + unidades sueltas (texto de los inputs). */
export interface BulkQuantity {
  bulks: string
  loose: string
}

export const emptyQuantity: BulkQuantity = { bulks: '', loose: '' }

/** "Bultos + sueltas" => unidades base. null si está vacío o es inválido. */
export function toBaseUnits(q: BulkQuantity, unitsPerBulk: number): number | null {
  if (q.bulks.trim() === '' && q.loose.trim() === '') return null
  const bulks = q.bulks.trim() === '' ? 0 : Number(q.bulks)
  const loose = q.loose.trim() === '' ? 0 : Number(q.loose)
  if (!Number.isInteger(bulks) || !Number.isInteger(loose) || bulks < 0 || loose < 0) return null
  return bulks * unitsPerBulk + loose
}

export function fromBaseUnits(baseUnits: number, unitsPerBulk: number): BulkQuantity {
  const units = Math.max(unitsPerBulk, 1)
  const loose = baseUnits % units
  return { bulks: String(Math.floor(baseUnits / units)), loose: loose ? String(loose) : '' }
}

/** "2 bultos + 3 u." (o "3 u." si no llega a un bulto) a partir de unidades base. */
export function formatUnits(baseUnits: number, unitsPerBulk: number) {
  const units = Math.max(unitsPerBulk, 1)
  const bulks = Math.floor(Math.abs(baseUnits) / units)
  const loose = Math.abs(baseUnits) % units
  return bulks === 0 && loose > 0 ? `${formatNumber(loose)} u.` : formatBulks(bulks, loose)
}

/** Diferencia con signo: "−1 bulto + 2 u.", "+3 bultos", "Sin diferencia". */
export function formatDifference(baseUnits: number, unitsPerBulk: number) {
  if (baseUnits === 0) return 'Sin diferencia'
  return `${baseUnits < 0 ? '−' : '+'}${formatUnits(baseUnits, unitsPerBulk)}`
}

export const COUNT_STATUS_BADGE: Record<StockCountStatus, 'warning' | 'success' | 'secondary'> = {
  Open: 'warning',
  Closed: 'success',
  Cancelled: 'secondary',
}
