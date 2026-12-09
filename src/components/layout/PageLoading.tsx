import { Skeleton } from '@/components/ui/skeleton'

export function PageLoading() {
  return (
    <div className="grid gap-4" role="status" aria-label="Cargando">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-28 w-full" />
      <Skeleton className="h-28 w-full" />
    </div>
  )
}
