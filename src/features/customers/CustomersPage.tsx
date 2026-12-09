import { useState } from 'react'
import { PencilIcon, PlusIcon, PowerIcon, PowerOffIcon, SearchIcon, StoreIcon } from 'lucide-react'
import { toast } from 'sonner'
import type { CustomerDto } from '@/api/types'
import { ActiveBadge, EmptyCard, ErrorCard, LoadingCard, PageHeader } from '@/components/layout/PageStates'
import { UserAvatar } from '@/components/layout/UserAvatar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Pagination } from '@/components/ui/pagination'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { useCustomers, useSalespeople, useSetCustomerActive } from './api'
import { CustomerFormDialog } from './CustomerFormDialog'

const ALL = 'all'
const UNASSIGNED = 'unassigned'
const PAGE_SIZE = 25

export function CustomersPage() {
  const [search, setSearch] = useState('')
  const [salesperson, setSalesperson] = useState(ALL)
  const [status, setStatus] = useState<'active' | 'inactive' | typeof ALL>('active')
  const [page, setPage] = useState(1)
  const debounced = useDebouncedValue(search.trim(), 300)

  const customers = useCustomers({
    search: debounced || undefined,
    salespersonId: salesperson === ALL || salesperson === UNASSIGNED ? undefined : salesperson,
    unassigned: salesperson === UNASSIGNED ? true : undefined,
    isActive: status === ALL ? undefined : status === 'active',
    page,
    pageSize: PAGE_SIZE,
  })
  const salespeople = useSalespeople()
  const setActive = useSetCustomerActive()
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<CustomerDto | null>(null)

  const openForm = (c: CustomerDto | null) => {
    setEditing(c)
    setFormOpen(true)
  }
  const toggle = (c: CustomerDto) =>
    setActive.mutate({ id: c.id, active: !c.isActive }, { onSuccess: () => toast.success(`${c.businessName} ${c.isActive ? 'desactivado' : 'activado'}.`) })

  const rows = customers.data?.items ?? []

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Clientes"
        description="Kioscos y comercios, y a qué preventista pertenece cada uno."
        actions={
          <Button onClick={() => openForm(null)}>
            <PlusIcon /> Nuevo cliente
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-[1fr_200px_140px]">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Buscar por nombre o código"
            className="pl-9"
            value={search}
            onChange={(e) => (setSearch(e.target.value), setPage(1))}
            aria-label="Buscar clientes"
          />
        </div>
        <Select value={salesperson} onValueChange={(v) => (setSalesperson(v), setPage(1))}>
          <SelectTrigger aria-label="Filtrar por preventista">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos los preventistas</SelectItem>
            <SelectItem value={UNASSIGNED}>Sin asignar</SelectItem>
            {salespeople.data?.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.fullName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(v) => (setStatus(v as typeof status), setPage(1))}>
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

      {customers.isPending ? (
        <LoadingCard />
      ) : customers.isError ? (
        <ErrorCard message="No se pudieron cargar los clientes." onRetry={() => void customers.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyCard icon={StoreIcon} title="No hay clientes con esos filtros." />
      ) : (
        <>
          <Card className={`divide-y py-0 ${customers.isPlaceholderData ? 'opacity-60' : ''}`}>
            {rows.map((c) => (
              <div key={c.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 font-medium">
                    <span className="truncate">{c.businessName}</span> <ActiveBadge active={c.isActive} />
                  </div>
                  <div className="font-mono text-xs text-muted-foreground">{c.code}</div>
                </div>
                <div className="hidden w-48 items-center gap-2 text-sm sm:flex">
                  {c.salespersonName ? (
                    <>
                      <UserAvatar name={c.salespersonName} />
                      <span className="truncate">{c.salespersonName}</span>
                    </>
                  ) : (
                    <span className="text-warning-foreground">Sin asignar</span>
                  )}
                </div>
                <Button variant="ghost" size="icon" onClick={() => openForm(c)} aria-label={`Editar ${c.businessName}`}>
                  <PencilIcon />
                </Button>
                <Button variant="ghost" size="icon" onClick={() => toggle(c)} aria-label={`${c.isActive ? 'Desactivar' : 'Activar'} ${c.businessName}`} title={c.isActive ? 'Desactivar' : 'Activar'}>
                  {c.isActive ? <PowerOffIcon /> : <PowerIcon />}
                </Button>
              </div>
            ))}
          </Card>
          <Pagination page={page} pageSize={PAGE_SIZE} total={customers.data.total} onPageChange={setPage} />
        </>
      )}

      <CustomerFormDialog open={formOpen} onOpenChange={setFormOpen} customer={editing} />
    </div>
  )
}
