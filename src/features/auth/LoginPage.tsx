import { useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { AlertCircleIcon, Loader2Icon } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { useLocation, useNavigate } from 'react-router'
import { z } from 'zod'
import { getErrorMessage } from '@/api/errors'
import { homePathFor, useAuth } from '@/auth/auth-context'
import { AppLogo } from '@/components/layout/AppLogo'
import { OfflineBanner } from '@/components/layout/OfflineBanner'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { PasswordInput } from '@/components/ui/password-input'

const loginSchema = z.object({
  username: z.string().trim().min(1, 'Ingresá tu usuario.'),
  password: z.string().min(1, 'Ingresá tu contraseña.'),
})
type LoginForm = z.infer<typeof loginSchema>

export function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [serverError, setServerError] = useState<string | null>(null)

  const form = useForm<LoginForm>({ resolver: zodResolver(loginSchema), defaultValues: { username: '', password: '' } })
  const { errors, isSubmitting } = form.formState

  const onSubmit = form.handleSubmit(async (values) => {
    setServerError(null)
    try {
      const user = await login(values.username, values.password)
      const from = (location.state as { from?: string } | null)?.from
      navigate(from && from !== '/login' ? from : homePathFor(user.role), { replace: true })
    } catch (error) {
      setServerError(getErrorMessage(error))
      form.setValue('password', '')
      form.setFocus('password')
    }
  })

  return (
    <div className="flex min-h-dvh flex-col bg-gradient-to-b from-accent via-background to-background">
      <OfflineBanner />
      <div className="flex flex-1 flex-col items-center justify-center px-5 py-10">
        <div className="mb-8 flex flex-col items-center gap-2 text-center">
          <AppLogo className="[&_svg]:size-14" textClassName="text-3xl" />
          <p className="text-sm text-muted-foreground">Gestión y preventa</p>
        </div>

        <form
          onSubmit={onSubmit}
          noValidate
          className="w-full max-w-sm space-y-5 rounded-2xl border bg-card p-6 shadow-sm"
          aria-labelledby="login-title"
        >
          <h1 id="login-title" className="text-xl font-semibold">
            Ingresar
          </h1>

          {serverError && (
            <div role="alert" className="flex items-start gap-2 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              <AlertCircleIcon className="mt-0.5 size-4 shrink-0" />
              {serverError}
            </div>
          )}

          <Field label="Usuario" htmlFor="username" error={errors.username?.message}>
            <Input
              id="username"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              className="h-12"
              aria-invalid={!!errors.username}
              {...form.register('username')}
            />
          </Field>

          <Field label="Contraseña" htmlFor="password" error={errors.password?.message}>
            <PasswordInput
              id="password"
              autoComplete="current-password"
              enterKeyHint="go"
              className="h-12"
              aria-invalid={!!errors.password}
              {...form.register('password')}
            />
          </Field>

          <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
            {isSubmitting && <Loader2Icon className="animate-spin" />}
            {isSubmitting ? 'Ingresando…' : 'Ingresar'}
          </Button>
        </form>

        <p className="mt-6 max-w-sm text-center text-xs text-muted-foreground">
          ¿Olvidaste tu contraseña? Pedile a un administrador que te la blanquee.
        </p>
      </div>
    </div>
  )
}
