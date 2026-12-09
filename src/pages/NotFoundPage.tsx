import { Link } from 'react-router'
import { AppLogo } from '@/components/layout/AppLogo'
import { Button } from '@/components/ui/button'

export function NotFoundPage() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <AppLogo />
      <h1 className="text-2xl font-bold">Esta página no existe</h1>
      <Button asChild>
        <Link to="/">Volver al inicio</Link>
      </Button>
    </div>
  )
}
