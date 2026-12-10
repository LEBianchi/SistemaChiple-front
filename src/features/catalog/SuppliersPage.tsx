import { useState } from 'react'
import { PencilIcon, PlusIcon, PowerIcon, PowerOffIcon, SearchIcon, TruckIcon } from 'lucide-react'
import type { SupplierDto } from '@/api/types'
import { ActiveBadge, EmptyCard, ErrorCard, LoadingCard, PageHeader } from '@/components/layout/PageStates'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { formatCuit } from '@/lib/utils'
import { useSetSupplierActive, useSuppliers } from './api'
import { SupplierDialog } from './SupplierDialog'

export function SuppliersPage() {
  const [search, setSearch] = useState('')
  const debounced = useDebouncedValue(search.trim(), 300)
  const suppliers = useSuppliers({ search: debounced || undefined })
  const setActive = useSetSupplierActive()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<SupplierDto | null>(null)

  const openDialog = (s: SupplierDto | null) => {
    setEditing(s)
    setOpen(true)
  }

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Proveedores"
        description="A quién le compra la distribuidora."
        actions={
          <Button onClick={() => openDialog(null)}>
            <PlusIcon /> Nuevo proveedor
          </Button>
        }
      />
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input type="search" placeholder="Buscar por nombre o CUIT" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Buscar proveedores" />
      </div>
      {suppliers.isPending ? (
        <LoadingCard rows={3} />
      ) : suppliers.isError ? (
        <ErrorCard message="No se pudieron cargar los proveedores." onRetry={() => void suppliers.refetch()} />
      ) : suppliers.data.length === 0 ? (
        <EmptyCard icon={TruckIcon} title={debounced ? 'No hay proveedores que coincidan.' : 'Todavía no hay proveedores.'} />
      ) : (
        <Card className="divide-y py-0">
          {suppliers.data.map((s) => (
            <div key={s.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-medium">
                  {s.name} <ActiveBadge active={s.isActive} />
                </div>
                <div className="text-xs text-muted-foreground">
                  {[s.taxId && `CUIT ${formatCuit(s.taxId)}`, s.phone].filter(Boolean).join(' · ') || 'Sin datos de contacto'}
                </div>
              </div>
              <Button variant="ghost" size="icon" onClick={() => openDialog(s)} aria-label={`Editar ${s.name}`}>
                <PencilIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setActive.mutate({ id: s.id, active: !s.isActive })}
                aria-label={`${s.isActive ? 'Desactivar' : 'Activar'} ${s.name}`}
                title={s.isActive ? 'Desactivar' : 'Activar'}
              >
                {s.isActive ? <PowerOffIcon /> : <PowerIcon />}
              </Button>
            </div>
          ))}
        </Card>
      )}
      <SupplierDialog supplier={editing} open={open} onOpenChange={setOpen} />
    </div>
  )
}
