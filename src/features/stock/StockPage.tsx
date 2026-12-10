import { useState } from 'react'
import { BoxesIcon, ClipboardCheckIcon, HistoryIcon, SearchIcon, SlidersHorizontalIcon, TruckIcon } from 'lucide-react'
import { Link } from 'react-router'
import { STOCK_STATUS_LABELS, type ProductDto, type StockStatus } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import { EmptyCard, ErrorCard, LoadingCard, PageHeader } from '@/components/layout/PageStates'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Pagination } from '@/components/ui/pagination'
import { StockBadge } from '@/components/ui/stock-badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useProducts } from '@/features/catalog/api'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { cn, formatNumber } from '@/lib/utils'
import { AdjustStockDialog } from './AdjustStockDialog'
import { useStockSummary } from './api'
import { KardexSheet } from './KardexSheet'

const PAGE_SIZE = 25

const TILES: { status: StockStatus; className: string; dot: string }[] = [
  { status: 'Out', className: 'data-[active=true]:border-destructive data-[active=true]:ring-destructive/30', dot: 'bg-destructive' },
  { status: 'Low', className: 'data-[active=true]:border-warning data-[active=true]:ring-warning/40', dot: 'bg-warning' },
  { status: 'Ok', className: 'data-[active=true]:border-success data-[active=true]:ring-success/30', dot: 'bg-success' },
]

export function StockPage() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<StockStatus | undefined>(undefined)
  const [page, setPage] = useState(1)
  const [kardex, setKardex] = useState<ProductDto | null>(null)
  const [adjusting, setAdjusting] = useState<ProductDto | null>(null)
  const { hasRole } = useAuth()
  const isAdmin = hasRole('Admin')
  const debounced = useDebouncedValue(search.trim(), 300)

  const summary = useStockSummary()
  const products = useProducts({ search: debounced || undefined, stockStatus: status, isActive: true, page, pageSize: PAGE_SIZE })
  const rows = products.data?.items ?? []

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Stock"
        description="Stock en tiempo real del depósito. Tocá un producto para ver su kardex."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link to="/admin/stock/cortes">
                <ClipboardCheckIcon /> Cortes de stock
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/admin/ingresos/nuevo">
                <TruckIcon /> Cargar ingreso
              </Link>
            </Button>
          </div>
        }
      />

      {/* Semáforo: también sirven de filtro */}
      <div className="grid grid-cols-3 gap-3">
        {TILES.map(({ status: s, className, dot }) => (
          <button
            key={s}
            type="button"
            data-active={status === s}
            aria-pressed={status === s}
            onClick={() => {
              setStatus(status === s ? undefined : s)
              setPage(1)
            }}
            className={cn('rounded-xl border bg-card p-4 text-left shadow-xs transition hover:shadow-md data-[active=true]:ring-[3px]', className)}
          >
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className={cn('size-2.5 rounded-full', dot)} /> {STOCK_STATUS_LABELS[s]}
            </span>
            <span className="mt-1 block text-3xl font-bold tabular-nums">{summary.data ? formatNumber(summary.data[s.toLowerCase() as 'ok' | 'low' | 'out']) : '–'}</span>
          </button>
        ))}
      </div>

      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          placeholder="Buscar por nombre, marca, código o EAN"
          className="pl-9"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value)
            setPage(1)
          }}
          aria-label="Buscar en el stock"
        />
      </div>

      {products.isPending ? (
        <LoadingCard />
      ) : products.isError ? (
        <ErrorCard message="No se pudo cargar el stock." onRetry={() => void products.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyCard icon={BoxesIcon} title={status ? `No hay productos con "${STOCK_STATUS_LABELS[status].toLowerCase()}".` : 'No hay productos activos.'} />
      ) : (
        <>
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Producto</TableHead>
                  <TableHead>Stock</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Unidades</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Mínimo</TableHead>
                  <TableHead className={isAdmin ? 'w-24' : 'w-12'}>
                    <span className="sr-only">Acciones</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className={products.isPlaceholderData ? 'opacity-60' : undefined}>
                {rows.map((p) => (
                  <TableRow key={p.id} className="cursor-pointer" onClick={() => setKardex(p)}>
                    <TableCell className="whitespace-normal">
                      <div className="font-medium">{p.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {p.code} · {p.presentationName} x {p.unitsPerBulk}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StockBadge stock={p.stock} showQuantity />
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">{formatNumber(p.stock.baseUnits)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums text-muted-foreground sm:table-cell">{p.minStock > 0 ? p.minStock : '—'}</TableCell>
                    <TableCell>
                      <div className="flex justify-end">
                        {isAdmin && (
                          <Button variant="ghost" size="icon" aria-label={`Ajustar stock de ${p.name}`} title="Ajustar stock" onClick={(e) => (e.stopPropagation(), setAdjusting(p))}>
                            <SlidersHorizontalIcon />
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" aria-label={`Movimientos de ${p.name}`} onClick={(e) => (e.stopPropagation(), setKardex(p))}>
                          <HistoryIcon />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <Pagination page={page} pageSize={PAGE_SIZE} total={products.data.total} onPageChange={setPage} />
        </>
      )}

      <KardexSheet product={kardex} onClose={() => setKardex(null)} />
      <AdjustStockDialog product={adjusting} onClose={() => setAdjusting(null)} />
    </div>
  )
}
