import { useEffect } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2Icon } from 'lucide-react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { getErrorMessage, isApiError } from '@/api/errors'
import { ROLE_LABELS, USER_ROLES, type UserDto } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { applyServerErrors } from '@/lib/form-errors'
import { fullNameSchema, passwordSchema, usernameSchema } from '@/lib/validation'
import { useCreateUser, useUpdateUser } from './api'

const createSchema = z.object({ username: usernameSchema, fullName: fullNameSchema, password: passwordSchema, role: z.enum(USER_ROLES) })
const editSchema = z.object({ username: z.string(), fullName: fullNameSchema, password: z.string(), role: z.enum(USER_ROLES) })
type UserForm = z.infer<typeof createSchema>

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** null => alta; un usuario => edición (nombre y rol). */
  user: UserDto | null
}

export function UserFormDialog({ open, onOpenChange, user }: Props) {
  const isEdit = user !== null
  const createUser = useCreateUser()
  const updateUser = useUpdateUser()
  const pending = createUser.isPending || updateUser.isPending

  const form = useForm<UserForm>({
    resolver: zodResolver(isEdit ? editSchema : createSchema),
    defaultValues: { username: '', fullName: '', password: '', role: 'Salesperson' },
  })
  const { errors } = form.formState

  useEffect(() => {
    if (open) form.reset({ username: user?.username ?? '', fullName: user?.fullName ?? '', password: '', role: user?.role ?? 'Salesperson' })
  }, [open, user, form])

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      if (isEdit) {
        await updateUser.mutateAsync({ id: user.id, fullName: values.fullName, role: values.role })
        toast.success('Usuario actualizado.')
      } else {
        await createUser.mutateAsync(values)
        toast.success(`Usuario "${values.username.toLowerCase()}" creado.`)
      }
      onOpenChange(false)
    } catch (error) {
      if (isApiError(error) && error.code === 'username_taken') {
        form.setError('username', { message: 'Ese usuario ya existe.' })
        return
      }
      if (!applyServerErrors(error, form.setError, ['username', 'fullName', 'password', 'role'])) toast.error(getErrorMessage(error))
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? 'Editar usuario' : 'Nuevo usuario'}</DialogTitle>
          <DialogDescription>
            {isEdit ? `@${user.username}` : 'El usuario entra con este nombre y la contraseña inicial que le pases.'}
          </DialogDescription>
        </DialogHeader>

        <form id="user-form" onSubmit={onSubmit} noValidate className="grid gap-4">
          {!isEdit && (
            <Field label="Usuario" htmlFor="username" error={errors.username?.message} hint="Sin espacios. Ej: juan.perez">
              <Input id="username" autoCapitalize="none" autoComplete="off" spellCheck={false} aria-invalid={!!errors.username} {...form.register('username')} />
            </Field>
          )}
          <Field label="Nombre y apellido" htmlFor="fullName" error={errors.fullName?.message}>
            <Input id="fullName" autoComplete="off" aria-invalid={!!errors.fullName} {...form.register('fullName')} />
          </Field>
          <Field label="Rol" htmlFor="role" error={errors.role?.message}>
            <Controller
              control={form.control}
              name="role"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="role" aria-invalid={!!errors.role}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {USER_ROLES.map((role) => (
                      <SelectItem key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>
          {!isEdit && (
            <Field label="Contraseña inicial" htmlFor="password" error={errors.password?.message} hint="Mínimo 8 caracteres, con letras y números.">
              <PasswordInput id="password" autoComplete="new-password" aria-invalid={!!errors.password} {...form.register('password')} />
            </Field>
          )}
        </form>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form="user-form" disabled={pending}>
            {pending && <Loader2Icon className="animate-spin" />}
            {isEdit ? 'Guardar cambios' : 'Crear usuario'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
