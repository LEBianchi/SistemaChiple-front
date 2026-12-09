import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { Loader2Icon, LogOutIcon, MonitorSmartphoneIcon } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { getErrorMessage, isApiError } from '@/api/errors'
import { endSession } from '@/api/http'
import { ROLE_LABELS } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import { UserAvatar } from '@/components/layout/UserAvatar'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { PasswordInput } from '@/components/ui/password-input'
import { applyServerErrors } from '@/lib/form-errors'
import { formatDateTime } from '@/lib/utils'
import { passwordSchema } from '@/lib/validation'
import { useChangePassword, useLogoutAll } from './api'

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Ingresá tu contraseña actual.'),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.newPassword === v.confirmPassword, { path: ['confirmPassword'], message: 'Las contraseñas no coinciden.' })
  .refine((v) => v.newPassword !== v.currentPassword, { path: ['newPassword'], message: 'Tiene que ser distinta a la actual.' })

type ChangePasswordForm = z.infer<typeof changePasswordSchema>

function ChangePasswordCard() {
  const changePassword = useChangePassword()
  const form = useForm<ChangePasswordForm>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' },
  })
  const { errors } = form.formState

  const onSubmit = form.handleSubmit(async ({ currentPassword, newPassword }) => {
    try {
      await changePassword.mutateAsync({ currentPassword, newPassword })
      form.reset()
      toast.success('Contraseña actualizada. Cerramos tus otras sesiones.')
    } catch (error) {
      if (isApiError(error) && error.code === 'invalid_current_password') {
        form.setError('currentPassword', { message: 'La contraseña actual no es correcta.' })
        return
      }
      if (!applyServerErrors(error, form.setError, ['currentPassword', 'newPassword'])) toast.error(getErrorMessage(error))
    }
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cambiar contraseña</CardTitle>
        <CardDescription>Al cambiarla se cierran tus sesiones en los otros dispositivos.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <Field label="Contraseña actual" htmlFor="currentPassword" error={errors.currentPassword?.message}>
            <PasswordInput id="currentPassword" autoComplete="current-password" aria-invalid={!!errors.currentPassword} {...form.register('currentPassword')} />
          </Field>
          <Field label="Nueva contraseña" htmlFor="newPassword" error={errors.newPassword?.message} hint="Mínimo 8 caracteres, con letras y números.">
            <PasswordInput id="newPassword" autoComplete="new-password" aria-invalid={!!errors.newPassword} {...form.register('newPassword')} />
          </Field>
          <Field label="Repetir nueva contraseña" htmlFor="confirmPassword" error={errors.confirmPassword?.message}>
            <PasswordInput id="confirmPassword" autoComplete="new-password" aria-invalid={!!errors.confirmPassword} {...form.register('confirmPassword')} />
          </Field>
          <Button type="submit" className="w-full sm:w-fit" disabled={changePassword.isPending}>
            {changePassword.isPending && <Loader2Icon className="animate-spin" />}
            Guardar contraseña
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}

export function AccountPage() {
  const { user, logout } = useAuth()
  const logoutAll = useLogoutAll()
  const [confirmAllOpen, setConfirmAllOpen] = useState(false)
  if (!user) return null

  const onLogoutAll = async () => {
    await logoutAll.mutateAsync()
    await endSession('logout')
    toast.success('Cerraste sesión en todos tus dispositivos.')
  }

  return (
    <div className="mx-auto grid max-w-2xl gap-6">
      <h1 className="text-2xl font-bold">Mi cuenta</h1>

      <Card>
        <CardContent className="flex items-center gap-4">
          <UserAvatar name={user.fullName} className="size-14 text-lg" />
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">{user.fullName}</p>
            <p className="truncate text-sm text-muted-foreground">
              @{user.username} · {ROLE_LABELS[user.role]}
            </p>
            <p className="text-xs text-muted-foreground">Último ingreso: {formatDateTime(user.lastLoginAt)}</p>
          </div>
        </CardContent>
      </Card>

      <ChangePasswordCard />

      <Card>
        <CardHeader>
          <CardTitle>Sesiones</CardTitle>
          <CardDescription>Tu sesión queda abierta y se cierra sola si pasás 5 días sin entrar.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:flex">
          <Button variant="outline" size="lg" onClick={() => void logout()}>
            <LogOutIcon /> Cerrar sesión
          </Button>
          <Button variant="ghost" size="lg" className="text-destructive hover:text-destructive" onClick={() => setConfirmAllOpen(true)}>
            <MonitorSmartphoneIcon /> Cerrar en todos los dispositivos
          </Button>
        </CardContent>
      </Card>

      <AlertDialog open={confirmAllOpen} onOpenChange={setConfirmAllOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Cerrar sesión en todos lados?</AlertDialogTitle>
            <AlertDialogDescription>Vas a tener que volver a ingresar en este y en todos tus otros dispositivos.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive hover:bg-destructive/90" onClick={() => void onLogoutAll()}>
              Cerrar todas
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
