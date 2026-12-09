import { useEffect } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2Icon } from 'lucide-react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { getErrorMessage, isApiError } from '@/api/errors'
import type { CustomerDto } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { applyServerErrors } from '@/lib/form-errors'
import { useSalespeople, useSaveCustomer } from './api'

const NONE = 'none'
const schema = z.object({
  businessName: z.string().trim().min(1, 'El nombre es obligatorio.').max(150, 'Máximo 150 caracteres.'),
  salespersonId: z.string(),
})
type FormValues = z.infer<typeof schema>

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  customer: CustomerDto | null
}

export function CustomerFormDialog({ open, onOpenChange, customer }: Props) {
  const salespeople = useSalespeople()
  const save = useSaveCustomer()
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { businessName: '', salespersonId: NONE } })
  const { errors } = form.formState

  useEffect(() => {
    if (open) form.reset({ businessName: customer?.businessName ?? '', salespersonId: customer?.salespersonId ?? NONE })
  }, [open, customer, form])

  // Si el preventista asignado ya no está activo, igual se muestra para no perderlo.
  const options = [...(salespeople.data ?? [])]
  if (customer?.salespersonId && !options.some((o) => o.id === customer.salespersonId))
    options.push({ id: customer.salespersonId, fullName: `${customer.salespersonName ?? 'Preventista'} (inactivo)` })

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const saved = await save.mutateAsync({
        id: customer?.id,
        businessName: values.businessName,
        salespersonId: values.salespersonId === NONE ? null : values.salespersonId,
        rowVersion: customer?.rowVersion,
      })
      toast.success(customer ? 'Cliente actualizado.' : `Cliente ${saved.code} creado.`)
      onOpenChange(false)
    } catch (error) {
      if (isApiError(error) && error.code === 'salesperson_invalid') form.setError('salespersonId', { message: error.message })
      else if (!applyServerErrors(error, form.setError, ['businessName', 'salespersonId'])) toast.error(getErrorMessage(error))
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{customer ? `Editar ${customer.code}` : 'Nuevo cliente'}</DialogTitle>
          <DialogDescription>El cliente aparece en el celular del preventista que lo tiene asignado.</DialogDescription>
        </DialogHeader>
        <form id="customer-form" onSubmit={onSubmit} noValidate className="grid gap-4">
          <Field label="Nombre del kiosco / comercio" htmlFor="businessName" error={errors.businessName?.message}>
            <Input id="businessName" autoComplete="off" aria-invalid={!!errors.businessName} {...form.register('businessName')} />
          </Field>
          <Field label="Preventista" htmlFor="salespersonId" error={errors.salespersonId?.message}>
            <Controller
              control={form.control}
              name="salespersonId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="salespersonId" aria-invalid={!!errors.salespersonId}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Sin asignar</SelectItem>
                    {options.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.fullName}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form="customer-form" disabled={save.isPending}>
            {save.isPending && <Loader2Icon className="animate-spin" />}
            {customer ? 'Guardar cambios' : 'Crear cliente'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
