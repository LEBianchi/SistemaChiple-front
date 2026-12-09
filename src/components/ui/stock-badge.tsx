import { STOCK_STATUS_LABELS, type StockLevel } from '@/api/types'
import { cn, formatBulks } from '@/lib/utils'

const DOT: Record<StockLevel['status'], string> = {
  Ok: 'bg-success',
  Low: 'bg-warning',
  Out: 'bg-destructive',
}

const TEXT: Record<StockLevel['status'], string> = {
  Ok: 'text-success',
  Low: 'text-warning-foreground',
  Out: 'text-destructive',
}

interface Props {
  stock: StockLevel
  /** "12 bultos + 3 u." en vez de la etiqueta del semáforo. */
  showQuantity?: boolean
  className?: string
}

/** Semáforo de stock: verde (hay), amarillo (bajo el mínimo), rojo (sin stock). El color nunca va solo: lleva texto. */
export function StockBadge({ stock, showQuantity = false, className }: Props) {
  const label = showQuantity
    ? stock.status === 'Out' && stock.looseUnits === 0
      ? 'Sin stock'
      : formatBulks(stock.bulks, stock.looseUnits)
    : STOCK_STATUS_LABELS[stock.status]
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap', TEXT[stock.status], className)}>
      <span className={cn('size-2.5 shrink-0 rounded-full', DOT[stock.status])} aria-hidden />
      {label}
      {showQuantity && stock.status === 'Low' && <span className="sr-only">(stock bajo)</span>}
    </span>
  )
}
