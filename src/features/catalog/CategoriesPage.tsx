import { useEffect, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2Icon, PencilIcon, PlusIcon, PowerIcon, PowerOffIcon, TagsIcon } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { getErrorMessage, isApiError } from '@/api/errors'
import type { CategoryDto } from '@/api/types'
import { ActiveBadge, EmptyCard, ErrorCard, LoadingCard, PageHeader } from '@/components/layout/PageStates'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { applyServerErrors } from '@/lib/form-errors'
import { useCategories, useSaveCategory, useSetCategoryActive } from './api'

const schema = z.object({ name: z.string().trim().min(1, 'El nombre es obligatorio.').max(80, 'Máximo 80 caracteres.') })
type FormValues = z.infer<typeof schema>

function CategoryDialog({ category, open, onOpenChange }: { category: CategoryDto | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const save = useSaveCategory()
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { name: '' } })

  useEffect(() => {
    if (open) form.reset({ name: category?.name ?? '' })
  }, [open, category, form])

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      await save.mutateAsync({ id: category?.id, name: values.name })
      toast.success(category ? 'Categoría actualizada.' : `Categoría "${values.name}" creada.`)
      onOpenChange(false)
    } catch (error) {
      if (isApiError(error) && error.code === 'category_name_taken') form.setError('name', { message: error.message })
      else if (!applyServerErrors(error, form.setError, ['name'])) toast.error(getErrorMessage(error))
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{category ? 'Renombrar categoría' : 'Nueva categoría'}</DialogTitle>
          <DialogDescription>Agrupa productos para filtrar rápido (Alfajores, Galletitas, Bebidas…).</DialogDescription>
        </DialogHeader>
        <form id="category-form" onSubmit={onSubmit} noValidate>
          <Field label="Nombre" htmlFor="category-name" error={form.formState.errors.name?.message}>
            <Input id="category-name" autoComplete="off" aria-invalid={!!form.formState.errors.name} {...form.register('name')} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form="category-form" disabled={save.isPending}>
            {save.isPending && <Loader2Icon className="animate-spin" />}
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function CategoriesPage() {
  const categories = useCategories()
  const setActive = useSetCategoryActive()
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<CategoryDto | null>(null)

  const openDialog = (c: CategoryDto | null) => {
    setEditing(c)
    setOpen(true)
  }

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Categorías"
        description="Desactivar una categoría no toca sus productos: solo deja de ofrecerse al cargar productos nuevos."
        actions={
          <Button onClick={() => openDialog(null)}>
            <PlusIcon /> Nueva categoría
          </Button>
        }
      />
      {categories.isPending ? (
        <LoadingCard rows={3} />
      ) : categories.isError ? (
        <ErrorCard message="No se pudieron cargar las categorías." onRetry={() => void categories.refetch()} />
      ) : categories.data.length === 0 ? (
        <EmptyCard icon={TagsIcon} title="Todavía no hay categorías." />
      ) : (
        <Card className="divide-y py-0">
          {categories.data.map((c) => (
            <div key={c.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 font-medium">
                  {c.name} <ActiveBadge active={c.isActive} />
                </div>
                <div className="text-xs text-muted-foreground">
                  {c.productCount} {c.productCount === 1 ? 'producto' : 'productos'}
                </div>
              </div>
              <Button variant="ghost" size="icon" onClick={() => openDialog(c)} aria-label={`Renombrar ${c.name}`}>
                <PencilIcon />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setActive.mutate({ id: c.id, active: !c.isActive })}
                aria-label={`${c.isActive ? 'Desactivar' : 'Activar'} ${c.name}`}
                title={c.isActive ? 'Desactivar' : 'Activar'}
              >
                {c.isActive ? <PowerOffIcon /> : <PowerIcon />}
              </Button>
            </div>
          ))}
        </Card>
      )}
      <CategoryDialog category={editing} open={open} onOpenChange={setOpen} />
    </div>
  )
}
