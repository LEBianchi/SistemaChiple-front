import { useState } from 'react'
import { ShoppingCartIcon } from 'lucide-react'
import { useAuth } from '@/auth/auth-context'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { CatalogSearch } from '@/features/sales/CatalogSearch'

const today = new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long' })

export function SalesHome() {
  const { user, offlineSession } = useAuth()
  const firstName = user?.fullName.split(' ')[0] ?? ''
  const [todayLabel] = useState(() => today.format(new Date()))

  return (
    <div className="grid gap-5">
      <div>
        <p className="text-sm text-muted-foreground first-letter:uppercase">{todayLabel}</p>
        <h1 className="text-2xl font-bold">¡Buenas, {firstName}!</h1>
        {offlineSession && <Badge variant="warning" className="mt-2">Trabajando sin conexión</Badge>}
      </div>

      {/* Acción principal, al alcance del pulgar */}
      <Button size="xl" className="w-full" disabled title="Llega en la Fase 4">
        <ShoppingCartIcon /> Nuevo pedido <span className="text-sm font-normal opacity-80">(Fase 4)</span>
      </Button>

      <CatalogSearch />
    </div>
  )
}
