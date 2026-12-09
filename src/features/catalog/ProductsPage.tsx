import { useState } from 'react'
import { HistoryIcon, MoreVerticalIcon, PackageIcon, PencilIcon, PlusIcon, PowerIcon, PowerOffIcon, SearchIcon } from 'lucide-react'
import { toast } from 'sonner'
import { STOCK_STATUS_LABELS, STOCK_STATUSES, type ProductDto, type StockStatus } from '@/api/types'
import { ActiveBadge, EmptyCard, ErrorCard, LoadingCard, PageHeader } from '@/components/layout/PageStates'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Pagination } from '@/components/ui/pagination'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { StockBadge } from '@/components/ui/stock-badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { KardexSheet } from '@/features/stock/KardexSheet'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { formatMoney } from '@/lib/utils'
import { useCategories, useProducts, useSetProductActive } from './api'
import { ProductFormDialog } from './ProductFormDialog'

const ALL = 'all'
const PAGE_SIZE = 25

function ProductActions({ product, onEdit, onKardex, onToggle }: { product: ProductDto; onEdit: () => void; onKardex: () => void; onToggle: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Acciones para ${product.name}`}>
          <MoreVerticalIcon className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onEdit}>
          <PencilIcon /> Editar
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onKardex}>
          <HistoryIcon /> Ver movimientos
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {product.isActive ? (
          <DropdownMenuItem variant="destructive" onSelect={onToggle}>
            <PowerOffIcon /> Desactivar
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={onToggle}>
            <PowerIcon /> Activar
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function ProductsPage() {
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState(ALL)
  const [stockStatus, setStockStatus] = useState<StockStatus | typeof ALL>(ALL)
  const [status, setStatus] = useState<'active' | 'inactive' | typeof ALL>('active')
  const [page, setPage] = useState(1)
  const debouncedSearch = useDebouncedValue(search.trim(), 300)

  const products = useProducts({
    search: debouncedSearch || undefined,
    categoryId: categoryId === ALL ? undefined : categoryId,
    stockStatus: stockStatus === ALL ? undefined : stockStatus,
    isActive: status === ALL ? undefined : status === 'active',
    page,
    pageSize: PAGE_SIZE,
  })
  const categories = useCategories()
  const setActive = useSetProductActive()

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<ProductDto | null>(null)
  const [kardex, setKardex] = useState<ProductDto | null>(null)

  // Cualquier cambio de filtro vuelve a la página 1.
  const filter = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v)
    setPage(1)
  }

  const openForm = (product: ProductDto | null) => {
    setEditing(product)
    setFormOpen(true)
  }
  const toggle = (p: ProductDto) =>
    setActive.mutate(
      { id: p.id, active: !p.isActive },
      { onSuccess: () => toast.success(`${p.name} ${p.isActive ? 'desactivado: ya no aparece en la preventa' : 'activado'}.`) },
    )

  const rows = products.data?.items ?? []

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Productos y precios"
        description="Catálogo y lista de precios (precio final con IVA por bulto)."
        actions={
          <Button onClick={() => openForm(null)}>
            <PlusIcon /> Nuevo producto
          </Button>
        }
      />

      <div className="grid gap-3 md:grid-cols-[1fr_180px_160px_140px]">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Buscar por nombre, marca, código o EAN"
            className="pl-9"
            value={search}
            onChange={(e) => filter(setSearch)(e.target.value)}
            aria-label="Buscar productos"
          />
        </div>
        <Select value={categoryId} onValueChange={filter(setCategoryId)}>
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
        <Select value={stockStatus} onValueChange={filter((v: string) => setStockStatus(v as StockStatus | typeof ALL))}>
          <SelectTrigger aria-label="Filtrar por stock">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todo el stock</SelectItem>
            {STOCK_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {STOCK_STATUS_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={filter((v: string) => setStatus(v as typeof status))}>
          <SelectTrigger aria-label="Filtrar por estado">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="active">Activos</SelectItem>
            <SelectItem value="inactive">Inactivos</SelectItem>
            <SelectItem value={ALL}>Todos</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {products.isPending ? (
        <LoadingCard />
      ) : products.isError ? (
        <ErrorCard message="No se pudo cargar el catálogo." onRetry={() => void products.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyCard icon={PackageIcon} title={debouncedSearch ? `No hay productos que coincidan con "${debouncedSearch}".` : 'No hay productos con esos filtros.'}>
          {!debouncedSearch && (
            <Button variant="outline" className="mt-2" onClick={() => openForm(null)}>
              <PlusIcon /> Cargar el primero
            </Button>
          )}
        </EmptyCard>
      ) : (
        <>
          <Card className="hidden py-0 md:flex">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28">Código</TableHead>
                  <TableHead>Producto</TableHead>
                  <TableHead className="text-right">Precio bulto</TableHead>
                  <TableHead>Stock</TableHead>
                  <TableHead className="w-12">
                    <span className="sr-only">Acciones</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className={products.isPlaceholderData ? 'opacity-60' : undefined}>
                {rows.map((p) => (
                  <TableRow key={p.id} className={p.isActive ? undefined : 'text-muted-foreground'}>
                    <TableCell className="font-mono text-xs">{p.code}</TableCell>
                    <TableCell className="whitespace-normal">
                      <div className="flex items-center gap-2 font-medium">
                        {p.name} <ActiveBadge active={p.isActive} />
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {[p.brand, p.categoryName, `${p.presentationName} x ${p.unitsPerBulk}`].filter(Boolean).join(' · ')}
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatMoney(p.price)}</TableCell>
                    <TableCell>
                      <button type="button" className="rounded-sm hover:underline" onClick={() => setKardex(p)} title="Ver movimientos">
                        <StockBadge stock={p.stock} showQuantity />
                      </button>
                    </TableCell>
                    <TableCell>
                      <ProductActions product={p} onEdit={() => openForm(p)} onKardex={() => setKardex(p)} onToggle={() => toggle(p)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>

          <ul className="grid gap-3 md:hidden">
            {rows.map((p) => (
              <li key={p.id}>
                <Card className="flex-row items-start gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 font-medium">
                      <span className="truncate">{p.name}</span> <ActiveBadge active={p.isActive} />
                    </div>
                    <div className="truncate text-xs text-muted-foreground">
                      {p.code} · {p.presentationName} x {p.unitsPerBulk}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="font-semibold tabular-nums">{formatMoney(p.price)}</span>
                      <StockBadge stock={p.stock} showQuantity />
                    </div>
                  </div>
                  <ProductActions product={p} onEdit={() => openForm(p)} onKardex={() => setKardex(p)} onToggle={() => toggle(p)} />
                </Card>
              </li>
            ))}
          </ul>

          <Pagination page={page} pageSize={PAGE_SIZE} total={products.data.total} onPageChange={setPage} />
        </>
      )}

      <ProductFormDialog open={formOpen} onOpenChange={setFormOpen} product={editing} />
      <KardexSheet product={kardex} onClose={() => setKardex(null)} />
    </div>
  )
}
