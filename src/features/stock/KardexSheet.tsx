import { useState } from 'react'
import { ArrowDownIcon, ArrowUpIcon, HistoryIcon } from 'lucide-react'
import { MOVEMENT_LABELS, type ProductDto } from '@/api/types'
import { ErrorCard, LoadingCard } from '@/components/layout/PageStates'
import { Pagination } from '@/components/ui/pagination'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { StockBadge } from '@/components/ui/stock-badge'
import { cn, formatDateTime, formatNumber } from '@/lib/utils'
import { useMovements } from './api'

/** Kardex de un producto: cada entrada/salida con saldo, quién y por qué. */
export function KardexSheet({ product, onClose }: { product: ProductDto | null; onClose: () => void }) {
  const [page, setPage] = useState(1)
  const movements = useMovements(product?.id ?? null, page)

  return (
    <Sheet
      open={product !== null}
      onOpenChange={(open) => {
        if (!open) {
          onClose()
          setPage(1)
        }
      }}
    >
      <SheetContent side="right" className="gap-4 overflow-y-auto p-5">
        {product && (
          <>
            <div className="grid gap-1 pr-8">
              <SheetTitle className="flex items-center gap-2 text-lg font-semibold">
                <HistoryIcon className="size-5 text-primary" /> Movimientos
              </SheetTitle>
              <SheetDescription className="text-sm text-muted-foreground">
                {product.code} · {product.name} ({product.presentationName} x {product.unitsPerBulk})
              </SheetDescription>
              <div className="mt-1">
                <StockBadge stock={product.stock} showQuantity />
              </div>
            </div>

            {movements.isPending ? (
              <LoadingCard rows={5} />
            ) : movements.isError ? (
              <ErrorCard message="No se pudieron cargar los movimientos." onRetry={() => void movements.refetch()} />
            ) : movements.data.items.length === 0 ? (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                Todavía no tiene movimientos. El stock entra con un ingreso de mercadería.
              </p>
            ) : (
              <>
                <ol className="grid gap-2">
                  {movements.data.items.map((m) => {
                    const isIn = m.quantity > 0
                    return (
                      <li key={m.id} className="flex gap-3 rounded-lg border p-3">
                        <span
                          className={cn(
                            'flex size-8 shrink-0 items-center justify-center rounded-full',
                            isIn ? 'bg-success/15 text-success' : 'bg-destructive/12 text-destructive',
                          )}
                        >
                          {isIn ? <ArrowDownIcon className="size-4" /> : <ArrowUpIcon className="size-4" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="font-medium">{MOVEMENT_LABELS[m.type]}</span>
                            <span className={cn('font-semibold tabular-nums', isIn ? 'text-success' : 'text-destructive')}>
                              {isIn ? '+' : ''}
                              {formatNumber(m.quantity)} u.
                            </span>
                          </div>
                          {m.reason && <p className="truncate text-sm text-muted-foreground">{m.reason}</p>}
                          <p className="text-xs text-muted-foreground">
                            {formatDateTime(m.occurredAt)} · {m.userName} · saldo {formatNumber(m.balanceAfter)} u.
                          </p>
                        </div>
                      </li>
                    )
                  })}
                </ol>
                <Pagination page={page} pageSize={movements.data.pageSize} total={movements.data.total} onPageChange={setPage} />
              </>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
