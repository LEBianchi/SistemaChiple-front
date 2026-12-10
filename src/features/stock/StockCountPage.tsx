import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowLeftIcon, BanIcon, CheckCircle2Icon, LockIcon, PackageSearchIcon, SaveIcon, SearchIcon, Trash2Icon } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { toast } from 'sonner'
import { getErrorMessage, isApiError } from '@/api/errors'
import { STOCK_COUNT_STATUS_LABELS, type ProductDto, type StockCountDto, type StockCountLineDto } from '@/api/types'
import { EmptyCard, ErrorCard, LoadingCard } from '@/components/layout/PageStates'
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
import { Input } from '@/components/ui/input'
import { Pagination } from '@/components/ui/pagination'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useCategories, useProducts } from '@/features/catalog/api'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { cn, formatDateTime, formatMoney, formatNumber } from '@/lib/utils'
import { BulkQuantityInput } from './BulkQuantityInput'
import { useFinishStockCount, useRegisterCount, useRemoveCount, useStockCount } from './counts-api'
import { COUNT_STATUS_BADGE, emptyQuantity, formatDifference, formatUnits, fromBaseUnits, toBaseUnits, type BulkQuantity } from './stock-format'

const PAGE_SIZE = 30
const ALL = 'all'

const diffClass = (n: number) => (n < 0 ? 'text-destructive' : n > 0 ? 'text-success' : 'text-muted-foreground')

export function StockCountPage() {
  const { id = '' } = useParams()
  const count = useStockCount(id)

  return (
    <div className="grid gap-6">
      <Button variant="ghost" className="justify-self-start" asChild>
        <Link to="/admin/stock/cortes">
          <ArrowLeftIcon /> Cortes de stock
        </Link>
      </Button>

      {count.isPending ? (
        <LoadingCard rows={8} />
      ) : count.isError ? (
        <ErrorCard
          message={isApiError(count.error) && count.error.status === 404 ? 'No encontramos ese corte.' : 'No se pudo cargar el corte.'}
          onRetry={() => void count.refetch()}
        />
      ) : (
        <CountView count={count.data} />
      )}
    </div>
  )
}

function CountView({ count }: { count: StockCountDto }) {
  const isOpen = count.status === 'Open'
  const [tab, setTab] = useState<'count' | 'counted'>(isOpen ? 'count' : 'counted')

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold">{count.notes || 'Corte de stock'}</h1>
            <Badge variant={COUNT_STATUS_BADGE[count.status]}>{STOCK_COUNT_STATUS_LABELS[count.status]}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Empezado por {count.startedByName} el {formatDateTime(count.startedAt)}
            {count.closedAt &&
              ` · ${count.status === 'Closed' ? 'Cerrado' : 'Anulado'} por ${count.closedByName ?? '—'} el ${formatDateTime(count.closedAt)}`}
          </p>
        </div>
        {isOpen && <FinishButtons count={count} />}
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Productos contados" value={formatNumber(count.lineCount)} />
        <Stat label="Con diferencia" value={formatNumber(count.linesWithDifference)} />
        <Stat label="Faltante (a precio de venta)" value={formatMoney(count.missingValue)} className={count.missingValue < 0 ? 'text-destructive' : undefined} />
        <Stat label="Sobrante (a precio de venta)" value={formatMoney(count.surplusValue)} className={count.surplusValue > 0 ? 'text-success' : undefined} />
      </div>

      {isOpen && (
        <p className="rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">
          Se puede seguir vendiendo: cada producto se compara con el stock del sistema <strong>en el momento en que lo contás</strong>.
          Al cerrar se aplica esa diferencia; lo que no cuentes no se toca.
        </p>
      )}

      {isOpen && (
        <div className="flex gap-1 rounded-lg bg-muted p-1 sm:w-fit" role="tablist" aria-label="Vista del corte">
          {(
            [
              ['count', 'Contar'],
              ['counted', `Contados (${count.lineCount})`],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={cn(
                'flex-1 rounded-md px-4 py-2 text-sm font-medium transition-colors sm:flex-none',
                tab === value ? 'bg-card shadow-xs' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {isOpen && tab === 'count' ? <CountWorksheet count={count} /> : <CountedLines count={count} />}
    </>
  )
}

function Stat({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <Card className="gap-1 p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn('text-2xl font-bold tabular-nums', className)}>{value}</p>
    </Card>
  )
}

// ------------------------------------------------------------------------------------------------
// Planilla de conteo
// ------------------------------------------------------------------------------------------------

function CountWorksheet({ count }: { count: StockCountDto }) {
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState<string>(ALL)
  const [page, setPage] = useState(1)
  const debounced = useDebouncedValue(search.trim(), 300)
  const categories = useCategories(true)
  const products = useProducts({
    search: debounced || undefined,
    categoryId: categoryId === ALL ? undefined : categoryId,
    isActive: true,
    page,
    pageSize: PAGE_SIZE,
  })
  const counted = useMemo(() => new Map(count.lines.map((l) => [l.productId, l])), [count.lines])
  const inputs = useRef(new Map<string, HTMLInputElement>())
  const rows = products.data?.items ?? []

  // Escáner: EAN + Enter => salta a la cantidad de ese producto.
  function onSearchKey(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const [only] = rows
    if (rows.length === 1 && only && debounced === search.trim()) inputs.current.get(only.id)?.focus()
  }

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_240px]">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Buscar o escanear (nombre, código o EAN)"
            className="pl-9"
            value={search}
            onChange={(e) => (setSearch(e.target.value), setPage(1))}
            onKeyDown={onSearchKey}
            aria-label="Buscar producto para contar"
            autoFocus
          />
        </div>
        <Select value={categoryId} onValueChange={(v) => (setCategoryId(v), setPage(1))}>
          <SelectTrigger aria-label="Filtrar por categoría">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todas las categorías</SelectItem>
            {categories.data?.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {products.isPending ? (
        <LoadingCard />
      ) : products.isError ? (
        <ErrorCard message="No se pudieron cargar los productos." onRetry={() => void products.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyCard icon={PackageSearchIcon} title={debounced ? `No hay productos con "${debounced}".` : 'No hay productos activos.'} />
      ) : (
        <>
          <ul className={cn('grid gap-2', products.isPlaceholderData && 'opacity-60')} aria-label="Productos para contar">
            {rows.map((p) => (
              <CountRow
                key={p.id}
                countId={count.id}
                product={p}
                line={counted.get(p.id)}
                inputRef={(el) => {
                  if (el) inputs.current.set(p.id, el)
                  else inputs.current.delete(p.id)
                }}
              />
            ))}
          </ul>
          <Pagination page={page} pageSize={PAGE_SIZE} total={products.data.total} onPageChange={setPage} />
        </>
      )}
    </div>
  )
}

function CountRow({
  countId,
  product,
  line,
  inputRef,
}: {
  countId: string
  product: ProductDto
  line: StockCountLineDto | undefined
  inputRef: (el: HTMLInputElement | null) => void
}) {
  const [value, setValue] = useState<BulkQuantity>(() => (line ? fromBaseUnits(line.countedBaseUnits, product.unitsPerBulk) : emptyQuantity))
  const [error, setError] = useState<string | null>(null)
  const register = useRegisterCount(countId)
  const remove = useRemoveCount(countId)
  const baseUnits = toBaseUnits(value, product.unitsPerBulk)
  const dirty = baseUnits !== null && baseUnits !== line?.countedBaseUnits

  async function save() {
    if (baseUnits === null) return setError('Cargá cuántos bultos (y unidades sueltas) hay.')
    if (!dirty) return
    try {
      await register.mutateAsync({ productId: product.id, countedBaseUnits: baseUnits })
      setError(null)
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }

  return (
    <li
      aria-label={product.name}
      className={cn('grid gap-3 rounded-xl border bg-card p-3 shadow-xs md:grid-cols-[1fr_auto]', line && 'border-success/40 bg-success/5')}
    >
      <div className="min-w-0">
        <p className="flex items-center gap-2 font-medium">
          {line && <CheckCircle2Icon className="size-4 shrink-0 text-success" aria-label="Contado" />}
          {product.name}
        </p>
        <p className="text-xs text-muted-foreground">
          {product.code}
          {product.barcode && ` · ${product.barcode}`} · {product.presentationName} x {product.unitsPerBulk}
        </p>
        {line && (
          <p className="mt-1 text-sm">
            Contado {formatUnits(line.countedBaseUnits, line.unitsPerBulk)} · sistema {formatUnits(line.theoreticalBaseUnits, line.unitsPerBulk)} ·{' '}
            <span className={cn('font-semibold', diffClass(line.differenceBaseUnits))}>
              {formatDifference(line.differenceBaseUnits, line.unitsPerBulk)}
              {line.differenceValue !== 0 && ` (${formatMoney(line.differenceValue)})`}
            </span>
          </p>
        )}
        {error && (
          <p role="alert" className="mt-1 text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <BulkQuantityInput
          ref={inputRef}
          value={value}
          onChange={(v) => (setValue(v), setError(null))}
          unitsPerBulk={product.unitsPerBulk}
          label={product.name}
          onEnter={() => void save()}
          invalid={!!error}
        />
        <Button size="sm" onClick={() => void save()} disabled={!dirty || register.isPending} aria-label={`Guardar conteo de ${product.name}`}>
          <SaveIcon /> {line ? 'Recontar' : 'Guardar'}
        </Button>
        {line && (
          <Button
            variant="ghost"
            size="icon"
            className="text-muted-foreground"
            onClick={() => remove.mutate(product.id, { onSuccess: () => setValue(emptyQuantity) })}
            disabled={remove.isPending}
            aria-label={`Quitar conteo de ${product.name}`}
          >
            <Trash2Icon />
          </Button>
        )}
      </div>
    </li>
  )
}

// ------------------------------------------------------------------------------------------------
// Contados / resultado
// ------------------------------------------------------------------------------------------------

function CountedLines({ count }: { count: StockCountDto }) {
  const [onlyDiff, setOnlyDiff] = useState(count.status !== 'Open' && count.linesWithDifference > 0)
  const lines = useMemo(() => {
    const list = onlyDiff ? count.lines.filter((l) => l.differenceBaseUnits !== 0) : count.lines
    // Con diferencia: primero lo que más plata representa.
    return onlyDiff ? [...list].sort((a, b) => Math.abs(b.differenceValue) - Math.abs(a.differenceValue)) : list
  }, [count.lines, onlyDiff])

  if (count.lines.length === 0)
    return <EmptyCard icon={PackageSearchIcon} title="Todavía no se contó ningún producto." />

  return (
    <div className="grid gap-3">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={onlyDiff} onChange={(e) => setOnlyDiff(e.target.checked)} className="size-4 accent-primary" />
        Solo los que tienen diferencia ({count.linesWithDifference})
      </label>
      <Card className="py-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Producto</TableHead>
              <TableHead className="text-right">Contado</TableHead>
              <TableHead className="hidden text-right md:table-cell">Sistema al contar</TableHead>
              <TableHead className="text-right">Diferencia</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Valor</TableHead>
              <TableHead className="hidden lg:table-cell">Contó</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((l) => (
              <TableRow key={l.productId}>
                <TableCell className="whitespace-normal">
                  <div className="font-medium">{l.productName}</div>
                  <div className="text-xs text-muted-foreground">
                    {l.productCode} · bulto x {l.unitsPerBulk}
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatUnits(l.countedBaseUnits, l.unitsPerBulk)}</TableCell>
                <TableCell className="hidden text-right tabular-nums text-muted-foreground md:table-cell">
                  {formatUnits(l.theoreticalBaseUnits, l.unitsPerBulk)}
                </TableCell>
                <TableCell className={cn('text-right font-medium tabular-nums', diffClass(l.differenceBaseUnits))}>
                  {formatDifference(l.differenceBaseUnits, l.unitsPerBulk)}
                </TableCell>
                <TableCell className={cn('hidden text-right tabular-nums sm:table-cell', diffClass(l.differenceBaseUnits))}>
                  {l.differenceValue !== 0 ? formatMoney(l.differenceValue) : '—'}
                </TableCell>
                <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                  {l.countedByName} · {formatDateTime(l.countedAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------
// Cerrar / anular
// ------------------------------------------------------------------------------------------------

function FinishButtons({ count }: { count: StockCountDto }) {
  const [action, setAction] = useState<'close' | 'cancel' | null>(null)
  const [error, setError] = useState<string | null>(null)
  const finish = useFinishStockCount(count.id)

  async function confirm() {
    if (!action) return
    try {
      const result = await finish.mutateAsync(action)
      setAction(null)
      toast.success(
        action === 'close'
          ? `Corte cerrado: se ajustaron ${result.linesWithDifference} ${result.linesWithDifference === 1 ? 'producto' : 'productos'}.`
          : 'Corte anulado. No se tocó el stock.',
      )
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }

  return (
    <div className="flex gap-2">
      <Button variant="outline" onClick={() => (setAction('cancel'), setError(null))}>
        <BanIcon /> Anular
      </Button>
      <Button onClick={() => (setAction('close'), setError(null))} disabled={count.lineCount === 0}>
        <LockIcon /> Cerrar corte
      </Button>

      <AlertDialog open={action !== null} onOpenChange={(o) => !o && setAction(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{action === 'close' ? '¿Cerrar el corte y ajustar el stock?' : '¿Anular el corte?'}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              {action === 'close' ? (
                <div className="grid gap-2 text-sm">
                  <span>
                    Se contaron <strong>{count.lineCount}</strong> productos y <strong>{count.linesWithDifference}</strong> tienen diferencia.
                  </span>
                  <span>
                    Faltante <strong className="text-destructive">{formatMoney(count.missingValue)}</strong> · sobrante{' '}
                    <strong className="text-success">{formatMoney(count.surplusValue)}</strong> (a precio de venta).
                  </span>
                  <span>
                    Las diferencias se aplican al stock con su movimiento en el kardex. Lo que no se contó no se toca. No se puede deshacer.
                  </span>
                </div>
              ) : (
                <span>Se descartan los {count.lineCount} conteos y el stock queda como está.</span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <Button variant={action === 'cancel' ? 'destructive' : 'default'} onClick={() => void confirm()} disabled={finish.isPending}>
              {finish.isPending ? 'Procesando…' : action === 'close' ? 'Cerrar y ajustar' : 'Anular corte'}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
