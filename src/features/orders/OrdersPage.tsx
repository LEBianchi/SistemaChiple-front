import { useState } from 'react'
import { ClipboardListIcon, PlusIcon, SearchIcon, WifiOffIcon } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { ORDER_STATUS_LABELS, ORDER_STATUSES, PAYMENT_CONDITION_LABELS, type OrderStatus } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import { EmptyCard, ErrorCard, LoadingCard, PageHeader } from '@/components/layout/PageStates'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Pagination } from '@/components/ui/pagination'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useSalespeople } from '@/features/customers/api'
import { ORDER_PATHS } from '@/features/sales/order-paths'
import { PendingOrders } from '@/features/sales/PendingOrders'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { cn, formatDateTime, formatMoney, formatNumber, todayIso } from '@/lib/utils'
import { useOrders } from './api'

const ALL = 'all'
const PAGE_SIZE = 25

/** Back-office: pedidos confirmados (con su remito) y anulados. */
export function OrdersPage() {
  const navigate = useNavigate()
  const { hasRole } = useAuth()
  const isAdmin = hasRole('Admin')
  const [from, setFrom] = useState(todayIso)
  const [to, setTo] = useState(todayIso)
  const [salesperson, setSalesperson] = useState<string>(ALL)
  const [status, setStatus] = useState<OrderStatus | typeof ALL>(ALL)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const debounced = useDebouncedValue(search.trim(), 300)
  const salespeople = useSalespeople()
  const orders = useOrders({
    from: from || undefined,
    to: to || undefined,
    salespersonId: salesperson === ALL ? undefined : salesperson,
    status: status === ALL ? undefined : status,
    search: debounced || undefined,
    page,
    pageSize: PAGE_SIZE,
  })
  const rows = orders.data?.items ?? []
  const resetPage = () => setPage(1)

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Pedidos y remitos"
        description="Lo que vendieron los preventistas. El stock se descuenta al confirmarse cada pedido."
        actions={
          isAdmin && (
            <Button asChild>
              <Link to="/admin/pedidos/nuevo">
                <PlusIcon /> Nuevo pedido
              </Link>
            </Button>
          )
        }
      />

      {isAdmin && <PendingOrders reviewPath={ORDER_PATHS.desktop.review} compact />}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[150px_150px_1fr_1fr_160px]">
        <label className="grid gap-1 text-xs text-muted-foreground">
          Desde
          <Input type="date" value={from} max={to || undefined} onChange={(e) => (setFrom(e.target.value), resetPage())} aria-label="Desde" />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          Hasta
          <Input type="date" value={to} min={from || undefined} onChange={(e) => (setTo(e.target.value), resetPage())} aria-label="Hasta" />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          Buscar
          <span className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              placeholder="N° de remito o cliente"
              className="pl-9"
              value={search}
              onChange={(e) => (setSearch(e.target.value), resetPage())}
              aria-label="Buscar pedidos"
            />
          </span>
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          Preventista
          <Select value={salesperson} onValueChange={(v) => (setSalesperson(v), resetPage())}>
            <SelectTrigger aria-label="Filtrar por preventista">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todos</SelectItem>
              {salespeople.data?.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.fullName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          Estado
          <Select value={status} onValueChange={(v) => (setStatus(v as OrderStatus | typeof ALL), resetPage())}>
            <SelectTrigger aria-label="Filtrar por estado">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todos</SelectItem>
              {ORDER_STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {ORDER_STATUS_LABELS[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>
      </div>

      {orders.isPending ? (
        <LoadingCard />
      ) : orders.isError ? (
        <ErrorCard message="No se pudieron cargar los pedidos." onRetry={() => void orders.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyCard icon={ClipboardListIcon} title="No hay pedidos con esos filtros.">
          <p className="text-sm text-muted-foreground">Probá ampliando las fechas.</p>
        </EmptyCard>
      ) : (
        <>
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Remito</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead className="hidden md:table-cell">Preventista</TableHead>
                  <TableHead className="hidden lg:table-cell">Condición</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Bultos</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className={orders.isPlaceholderData ? 'opacity-60' : undefined}>
                {rows.map((o) => (
                  <TableRow key={o.id} className="cursor-pointer" onClick={() => navigate(`/admin/pedidos/${o.id}`)}>
                    <TableCell>
                      <Link to={`/admin/pedidos/${o.id}`} className="font-medium tabular-nums hover:underline" onClick={(e) => e.stopPropagation()}>
                        {o.deliveryNoteNumber}
                      </Link>
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        {formatDateTime(o.confirmedAt)}
                        {o.source === 'OfflineSync' && (
                          <span title={`Tomado sin señal el ${formatDateTime(o.orderedAt)}`}>
                            <WifiOffIcon className="size-3" aria-label="Tomado sin señal" />
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <div>{o.customerName}</div>
                      <div className="text-xs text-muted-foreground">{o.customerCode}</div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{o.salespersonName}</TableCell>
                    <TableCell className="hidden lg:table-cell">{PAYMENT_CONDITION_LABELS[o.paymentCondition]}</TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">{formatNumber(o.totalQuantity)}</TableCell>
                    <TableCell className={cn('text-right font-medium tabular-nums', o.status === 'Cancelled' && 'text-muted-foreground line-through')}>
                      {formatMoney(o.total)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={o.status === 'Cancelled' ? 'destructive' : 'success'}>{ORDER_STATUS_LABELS[o.status]}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <Pagination page={page} pageSize={PAGE_SIZE} total={orders.data.total} onPageChange={setPage} />
        </>
      )}
    </div>
  )
}
