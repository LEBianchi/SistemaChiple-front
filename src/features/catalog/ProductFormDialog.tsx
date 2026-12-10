import { useEffect, useId } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2Icon, LockIcon } from 'lucide-react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { getErrorMessage, isApiError } from '@/api/errors'
import type { ProductDto } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { applyServerErrors } from '@/lib/form-errors'
import { isValidGs1, normalizeBarcode, parseDecimal } from '@/lib/validation'
import { useBrands, useCategories, useSaveProduct, useSuppliers } from './api'

const NONE = 'none'

const schema = z.object({
  code: z.string().trim().max(30, 'Máximo 30 caracteres.').regex(/^[A-Za-z0-9._-]*$/, 'Solo letras, números, punto y guiones (sin espacios).'),
  name: z.string().trim().min(1, 'El nombre es obligatorio.').max(150, 'Máximo 150 caracteres.'),
  brand: z.string().trim().max(60, 'Máximo 60 caracteres.'),
  categoryId: z.string(),
  preferredSupplierId: z.string(),
  barcode: z
    .string()
    .transform(normalizeBarcode)
    .refine((v) => v === '' || isValidGs1(v), 'Código inválido: tiene que ser un EAN-8, EAN-13 o DUN-14 (revisá el último dígito).'),
  unitsPerBulk: z.string().refine((v) => /^\d+$/.test(v.trim()) && +v >= 1 && +v <= 10_000, 'Entre 1 y 10.000.'),
  price: z.string().refine((v) => {
    const n = parseDecimal(v)
    return Number.isFinite(n) && n >= 0 && n <= 999_999_999
  }, 'Ingresá un precio válido (ej. 18500 o 18.500,50).'),
  minStock: z.string().refine((v) => /^\d*$/.test(v.trim()) && +v <= 100_000, 'Número de bultos (0 = sin alerta).'),
})
type FormValues = z.input<typeof schema>

const FIELDS = ['code', 'name', 'brand', 'categoryId', 'preferredSupplierId', 'barcode', 'unitsPerBulk', 'price', 'minStock'] as const

const CODE_ERRORS: Record<string, (typeof FIELDS)[number]> = {
  product_code_taken: 'code',
  barcode_taken: 'barcode',
  units_per_bulk_locked: 'unitsPerBulk',
  price_change_forbidden: 'price',
  category_unavailable: 'categoryId',
  supplier_unavailable: 'preferredSupplierId',
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** null => alta. */
  product: ProductDto | null
  /** Alta con datos precargados (ej: un renglón leído de una factura). Pasarlo memoizado: si cambia, se resetea el form. */
  initial?: Partial<Pick<FormValues, 'name' | 'brand' | 'barcode' | 'unitsPerBulk' | 'preferredSupplierId'>>
  onSaved?: (product: ProductDto) => void
}

function toForm(p: ProductDto | null): FormValues {
  return {
    code: p?.code ?? '',
    name: p?.name ?? '',
    brand: p?.brand ?? '',
    categoryId: p?.categoryId ?? NONE,
    preferredSupplierId: p?.preferredSupplierId ?? NONE,
    barcode: p?.barcode ?? '',
    unitsPerBulk: p ? String(p.unitsPerBulk) : '',
    price: p ? String(p.price).replace('.', ',') : '',
    minStock: p ? String(p.minStock) : '0',
  }
}

export function ProductFormDialog({ open, onOpenChange, product, initial, onSaved }: Props) {
  const isEdit = product !== null
  const { hasRole } = useAuth()
  const canEditPrice = !isEdit || hasRole('Admin')
  const brandsListId = useId()

  const brands = useBrands()
  const categories = useCategories()
  const suppliers = useSuppliers()
  const save = useSaveProduct()

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: toForm(null) })
  const { errors } = form.formState

  useEffect(() => {
    if (open) form.reset(product ? toForm(product) : { ...toForm(null), ...initial })
  }, [open, product, form, initial])

  // Activas + la que ya tiene asignada (aunque esté inactiva), para no "perderla" al editar.
  const categoryOptions = (categories.data ?? []).filter((c) => c.isActive || c.id === product?.categoryId)
  const supplierOptions = (suppliers.data ?? []).filter((s) => s.isActive || s.id === product?.preferredSupplierId)

  const onSubmit = form.handleSubmit(async (raw) => {
    const values = schema.parse(raw)
    try {
      const saved = await save.mutateAsync({
        id: product?.id,
        code: values.code || null,
        name: values.name,
        brand: values.brand || null,
        categoryId: values.categoryId === NONE ? null : values.categoryId,
        preferredSupplierId: values.preferredSupplierId === NONE ? null : values.preferredSupplierId,
        barcode: values.barcode || null,
        unitsPerBulk: Number(values.unitsPerBulk),
        price: parseDecimal(values.price),
        minStock: Number(values.minStock || 0),
        rowVersion: product?.rowVersion,
      })
      toast.success(isEdit ? 'Producto actualizado.' : `Producto ${saved.code} creado.`)
      onSaved?.(saved)
      onOpenChange(false)
    } catch (error) {
      const field = isApiError(error) ? CODE_ERRORS[error.code] : undefined
      if (field) {
        form.setError(field, { type: 'server', message: getErrorMessage(error) })
        return
      }
      if (!applyServerErrors(error, form.setError, FIELDS)) toast.error(getErrorMessage(error))
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? `Editar ${product.code}` : 'Nuevo producto'}</DialogTitle>
          <DialogDescription>
            {isEdit ? product.name : 'Se vende por bulto. El stock se carga después con un ingreso de mercadería.'}
          </DialogDescription>
        </DialogHeader>

        <form id="product-form" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
          <Field label="Nombre" htmlFor="name" error={errors.name?.message} className="sm:col-span-2">
            <Input id="name" autoComplete="off" aria-invalid={!!errors.name} {...form.register('name')} />
          </Field>

          <Field label="Marca" htmlFor="brand" error={errors.brand?.message}>
            <Input id="brand" list={brandsListId} autoComplete="off" aria-invalid={!!errors.brand} {...form.register('brand')} />
            <datalist id={brandsListId}>
              {brands.data?.map((b) => <option key={b} value={b} />)}
            </datalist>
          </Field>

          <Field label="Código interno" htmlFor="code" error={errors.code?.message} hint={isEdit ? undefined : 'Vacío = se genera solo (P00001…).'}>
            <Input id="code" autoCapitalize="characters" autoComplete="off" spellCheck={false} placeholder={isEdit ? undefined : 'Automático'} aria-invalid={!!errors.code} {...form.register('code')} />
          </Field>

          <Field label="Categoría" htmlFor="categoryId" error={errors.categoryId?.message}>
            <Controller
              control={form.control}
              name="categoryId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="categoryId" aria-invalid={!!errors.categoryId}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Sin categoría</SelectItem>
                    {categoryOptions.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                        {!c.isActive && ' (inactiva)'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>

          <Field label="Proveedor habitual" htmlFor="preferredSupplierId" error={errors.preferredSupplierId?.message}>
            <Controller
              control={form.control}
              name="preferredSupplierId"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="preferredSupplierId" aria-invalid={!!errors.preferredSupplierId}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Sin proveedor</SelectItem>
                    {supplierOptions.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                        {!s.isActive && ' (inactivo)'}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>

          <Field label="Código de barras (EAN)" htmlFor="barcode" error={errors.barcode?.message} hint="Escanealo o tipealo. Opcional." className="sm:col-span-2">
            <Input
              id="barcode"
              inputMode="numeric"
              autoComplete="off"
              aria-invalid={!!errors.barcode}
              // El escáner "tipea" el código + Enter: que el Enter no mande el formulario a medio cargar.
              onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
              {...form.register('barcode')}
            />
          </Field>

          <Field
            label="Unidades por bulto"
            htmlFor="unitsPerBulk"
            error={errors.unitsPerBulk?.message}
            hint={isEdit && !product.canChangeUnitsPerBulk ? 'Bloqueado: ya tuvo movimientos de stock.' : 'Ej: 24 alfajores por caja.'}
          >
            <Input
              id="unitsPerBulk"
              inputMode="numeric"
              // readOnly (no disabled): react-hook-form igual tiene que mandar el valor.
              readOnly={isEdit && !product.canChangeUnitsPerBulk}
              className="read-only:bg-muted read-only:text-muted-foreground"
              aria-invalid={!!errors.unitsPerBulk}
              {...form.register('unitsPerBulk')}
            />
          </Field>

          <Field
            label="Precio final por bulto (con IVA)"
            htmlFor="price"
            error={errors.price?.message}
            hint={canEditPrice ? undefined : 'Solo un administrador puede cambiar precios.'}
          >
            <div className="relative">
              <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">$</span>
              <Input id="price" inputMode="decimal" className="pl-7 read-only:bg-muted read-only:text-muted-foreground" readOnly={!canEditPrice} aria-invalid={!!errors.price} {...form.register('price')} />
              {!canEditPrice && <LockIcon className="absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />}
            </div>
          </Field>

          <Field label="Stock mínimo (bultos)" htmlFor="minStock" error={errors.minStock?.message} hint="Con esto o menos se marca en amarillo. 0 = sin alerta.">
            <Input id="minStock" inputMode="numeric" aria-invalid={!!errors.minStock} {...form.register('minStock')} />
          </Field>
        </form>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form="product-form" disabled={save.isPending}>
            {save.isPending && <Loader2Icon className="animate-spin" />}
            {isEdit ? 'Guardar cambios' : 'Crear producto'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
