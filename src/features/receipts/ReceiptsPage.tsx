import { useState } from 'react'
import { CameraIcon, PlusIcon, SearchIcon, TruckIcon } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { RECEIPT_STATUS_LABELS, RECEIPT_STATUSES, type GoodsReceiptStatus } from '@/api/types'
import { EmptyCard, ErrorCard, LoadingCard, PageHeader } from '@/components/layout/PageStates'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Pagination } from '@/components/ui/pagination'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { formatDate, formatDateTime, formatMoney, formatNumber } from '@/lib/utils'
import { useReceipts } from './api'

const ALL = 'all'
const PAGE_SIZE = 25
const STATUS_BADGE: Record<GoodsReceiptStatus, 'warning' | 'success' | 'secondary'> = { Draft: 'warning', Confirmed: 'success', Discarded: 'secondary' }

export function ReceiptsPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<GoodsReceiptStatus | typeof ALL>(ALL)
  const [page, setPage] = useState(1)
  const debounced = useDebouncedValue(search.trim(), 300)
  const receipts = useReceipts({ search: debounced || undefined, status: status === ALL ? undefined : status, page, pageSize: PAGE_SIZE })
  const rows = receipts.data?.items ?? []

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Ingresos de mercadería"
        description="Lo que entra al depósito. El stock se suma recién al confirmar."
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="/admin/ingresos/factura">
                <CameraIcon /> Desde foto de factura
              </Link>
            </Button>
            <Button asChild>
              <Link to="/admin/ingresos/nuevo">
                <PlusIcon /> Nuevo ingreso
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" placeholder="Buscar por proveedor o n° de factura" className="pl-9" value={search} onChange={(e) => (setSearch(e.target.value), setPage(1))} aria-label="Buscar ingresos" />
        </div>
        <Select value={status} onValueChange={(v) => (setStatus(v as GoodsReceiptStatus | typeof ALL), setPage(1))}>
          <SelectTrigger aria-label="Filtrar por estado">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos los estados</SelectItem>
            {RECEIPT_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {RECEIPT_STATUS_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {receipts.isPending ? (
        <LoadingCard />
      ) : receipts.isError ? (
        <ErrorCard message="No se pudieron cargar los ingresos." onRetry={() => void receipts.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyCard icon={TruckIcon} title="No hay ingresos con esos filtros.">
          <Button variant="outline" className="mt-2" asChild>
            <Link to="/admin/ingresos/nuevo">
              <PlusIcon /> Cargar un ingreso
            </Link>
          </Button>
        </EmptyCard>
      ) : (
        <>
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Proveedor / factura</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Bultos</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Costo</TableHead>
                  <TableHead>Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className={receipts.isPlaceholderData ? 'opacity-60' : undefined}>
                {rows.map((r) => (
                  <TableRow key={r.id} className="cursor-pointer" onClick={() => navigate(`/admin/ingresos/${r.id}`)}>
                    <TableCell>
                      <Link to={`/admin/ingresos/${r.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                        {formatDateTime(r.createdAt)}
                      </Link>
                      <div className="text-xs text-muted-foreground">{r.createdByName}</div>
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      <div>{r.supplierName ?? <span className="text-muted-foreground">Sin proveedor</span>}</div>
                      <div className="text-xs text-muted-foreground">
                        {[r.source === 'InvoiceScan' && 'desde foto', r.supplierInvoiceNumber, r.invoiceDate && formatDate(r.invoiceDate), `${r.lineCount} renglones`].filter(Boolean).join(' · ')}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">{formatNumber(r.totalQuantity)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">{r.totalCost > 0 ? formatMoney(r.totalCost) : '—'}</TableCell>
                    <TableCell>
                      <Badge variant={STATUS_BADGE[r.status]}>{RECEIPT_STATUS_LABELS[r.status]}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <Pagination page={page} pageSize={PAGE_SIZE} total={receipts.data.total} onPageChange={setPage} />
        </>
      )}
    </div>
  )
}
