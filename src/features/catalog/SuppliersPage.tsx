import { useEffect, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2Icon, PencilIcon, PlusIcon, PowerIcon, PowerOffIcon, SearchIcon, TruckIcon } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { getErrorMessage, isApiError } from '@/api/errors'
import type { SupplierDto } from '@/api/types'
import { ActiveBadge, EmptyCard, ErrorCard, LoadingCard, PageHeader } from '@/components/layout/PageStates'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { applyServerErrors } from '@/lib/form-errors'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { useSaveSupplier, useSetSupplierActive, useSuppliers } from './api'

const schema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio.').max(150, 'Máximo 150 caracteres.'),
  taxId: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{11}$/.test(v.replace(/[-. ]/g, '')), 'El CUIT tiene 11 números (con o sin guiones).'),
  phone: z.string().trim().max(30, 'Máximo 30 caracteres.'),
})
type FormValues = z.infer<typeof schema>

const formatCuit = (taxId: string) => (taxId.length === 11 ? `${taxId.slice(0, 2)}-${taxId.slice(2, 10)}-${taxId.slice(10)}` : taxId)

function SupplierDialog({ supplier, open, onOpenChange }: { supplier: SupplierDto | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const save = useSaveSupplier()
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { name: '', taxId: '', phone: '' } })
  const { errors } = form.formState

  useEffect(() => {
    if (open) form.reset({ name: supplier?.name ?? '', taxId: supplier?.taxId ? formatCuit(supplier.taxId) : '', phone: supplier?.phone ?? '' })
  }, [open, supplier, form])

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await save.mutateAsync({ id: supplier?.id, name: values.name, taxId: values.taxId || null, phone: values.phone || null })
      toast.success(supplier ? 'Proveedor actualizado.' : `Proveedor "${values.name}" creado.`)
      onOpenChange(false)
    } catch (error) {
      if (isApiError(error) && error.code === 'supplier_name_taken') form.setError('name', { message: error.message })
      else if (isApiError(error) && error.code === 'supplier_tax_id_taken') form.setError('taxId', { message: error.message })
      else if (!applyServerErrors(error, form.setError, ['name', 'taxId', 'phone'])) toast.error(getErrorMessage(error))
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{supplier ? 'Editar proveedor' : 'Nuevo proveedor'}</DialogTitle>
          <DialogDescription>Se usa en los ingresos de mercadería (y, en la Fase 7, para leer sus facturas).</DialogDescription>
        </DialogHeader>
        <form id="supplier-form" onSubmit={onSubmit} noValidate className="grid gap-4">
          <Field label="Nombre / razón social" htmlFor="supplier-name" error={errors.name?.message}>
            <Input id="supplier-name" autoComplete="off" aria-invalid={!!errors.name} {...form.register('name')} />
          </Field>
          <Field label="CUIT" htmlFor="supplier-taxId" error={errors.taxId?.message} hint="Opcional.">
            <Input id="supplier-taxId" inputMode="numeric" placeholder="30-12345678-9" aria-invalid={!!errors.taxId} {...form.register('taxId')} />
          </Field>
          <Field label="Teléfono" htmlFor="supplier-phone" error={errors.phone?.message} hint="Opcional.">
            <Input id="supplier-phone" type="tel" autoComplete="off" aria-invalid={!!errors.phone} {...form.register('phone')} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form="supplier-form" disabled={save.isPending}>
            {save.isPending && <Loader2Icon className="animate-spin" />}
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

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
