import { useEffect } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2Icon } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { getErrorMessage, isApiError } from '@/api/errors'
import type { SupplierDto } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { applyServerErrors } from '@/lib/form-errors'
import { formatCuit } from '@/lib/utils'
import { useSaveSupplier } from './api'

const schema = z.object({
  name: z.string().trim().min(1, 'El nombre es obligatorio.').max(150, 'Máximo 150 caracteres.'),
  taxId: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{11}$/.test(v.replace(/[-. ]/g, '')), 'El CUIT tiene 11 números (con o sin guiones).'),
  phone: z.string().trim().max(30, 'Máximo 30 caracteres.'),
})
type FormValues = z.infer<typeof schema>


interface SupplierDialogProps {
  supplier: SupplierDto | null
  open: boolean
  onOpenChange: (o: boolean) => void
  /** Alta con datos precargados (ej: leídos de una factura). Pasarlo memoizado: si cambia, se resetea el form. */
  initial?: { name?: string | null; taxId?: string | null }
  onSaved?: (supplier: SupplierDto) => void
}

export function SupplierDialog({ supplier, open, onOpenChange, initial, onSaved }: SupplierDialogProps) {
  const save = useSaveSupplier()
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { name: '', taxId: '', phone: '' } })
  const { errors } = form.formState

  useEffect(() => {
    if (open)
      form.reset({
        name: supplier?.name ?? initial?.name ?? '',
        taxId: supplier?.taxId ? formatCuit(supplier.taxId) : (initial?.taxId ?? ''),
        phone: supplier?.phone ?? '',
      })
  }, [open, supplier, form, initial])

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const saved = await save.mutateAsync({ id: supplier?.id, name: values.name, taxId: values.taxId || null, phone: values.phone || null })
      toast.success(supplier ? 'Proveedor actualizado.' : `Proveedor "${values.name}" creado.`)
      onSaved?.(saved)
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
          <DialogDescription>Se usa en los ingresos de mercadería. Con el CUIT se reconocen solas sus facturas.</DialogDescription>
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
