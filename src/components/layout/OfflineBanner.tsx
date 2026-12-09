import { WifiOffIcon } from 'lucide-react'
import { useOnlineStatus } from '@/lib/use-online-status'

export function OfflineBanner() {
  const online = useOnlineStatus()
  if (online) return null
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-warning px-3 py-1.5 text-sm font-medium text-warning-foreground">
      <WifiOffIcon className="size-4" />
      Sin conexión. Algunas acciones no van a estar disponibles.
    </div>
  )
}
