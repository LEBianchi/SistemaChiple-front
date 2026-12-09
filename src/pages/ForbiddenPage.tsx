import { ShieldAlertIcon } from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'

export function ForbiddenPage() {
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 p-6 text-center">
      <ShieldAlertIcon className="size-12 text-destructive" />
      <h1 className="text-2xl font-bold">Sin permiso</h1>
      <p className="max-w-sm text-muted-foreground">Tu rol no tiene acceso a esta pantalla. Si creés que es un error, hablá con un administrador.</p>
      <Button asChild>
        <Link to="/">Ir al inicio</Link>
      </Button>
    </div>
  )
}
