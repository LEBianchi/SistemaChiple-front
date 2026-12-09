import { useEffect } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2Icon } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { getErrorMessage } from '@/api/errors'
import type { UserDto } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { PasswordInput } from '@/components/ui/password-input'
import { applyServerErrors } from '@/lib/form-errors'
import { passwordSchema } from '@/lib/validation'
import { useResetPassword } from './api'

const schema = z.object({ newPassword: passwordSchema })
type ResetForm = z.infer<typeof schema>

export function ResetPasswordDialog({ user, onClose }: { user: UserDto | null; onClose: () => void }) {
  const resetPassword = useResetPassword()
  const form = useForm<ResetForm>({ resolver: zodResolver(schema), defaultValues: { newPassword: '' } })
  const { errors } = form.formState

  useEffect(() => {
    if (user) form.reset({ newPassword: '' })
  }, [user, form])

  const onSubmit = form.handleSubmit(async ({ newPassword }) => {
    if (!user) return
    try {
      await resetPassword.mutateAsync({ id: user.id, newPassword })
      toast.success(`Contraseña de ${user.fullName} blanqueada. Se cerraron sus sesiones.`)
      onClose()
    } catch (error) {
      if (!applyServerErrors(error, form.setError, ['newPassword'])) toast.error(getErrorMessage(error))
    }
  })

  return (
    <Dialog open={user !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Blanquear contraseña</DialogTitle>
          <DialogDescription>
            {user?.fullName} (@{user?.username}) va a tener que ingresar de nuevo con la contraseña nueva en todos sus dispositivos.
          </DialogDescription>
        </DialogHeader>
        <form id="reset-form" onSubmit={onSubmit} noValidate className="grid gap-4">
          <Field label="Nueva contraseña" htmlFor="newPassword" error={errors.newPassword?.message} hint="Mínimo 8 caracteres, con letras y números.">
            <PasswordInput id="newPassword" autoComplete="new-password" aria-invalid={!!errors.newPassword} {...form.register('newPassword')} />
          </Field>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" form="reset-form" disabled={resetPassword.isPending}>
            {resetPassword.isPending && <Loader2Icon className="animate-spin" />}
            Blanquear
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
