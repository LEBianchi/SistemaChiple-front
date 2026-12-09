import { useState } from 'react'
import { SearchIcon, StoreIcon } from 'lucide-react'
import { useAuth } from '@/auth/auth-context'
import { ErrorCard } from '@/components/layout/PageStates'
import { Skeleton } from '@/components/ui/skeleton'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { cn } from '@/lib/utils'
import { useMyCustomers } from './api'

/** Cartera del preventista (el Admin ve todas, con el preventista de cada uno). */
export function SalesCustomersPage() {
  const { hasRole } = useAuth()
  const isAdmin = hasRole('Admin')
  const [text, setText] = useState('')
  const search = useDebouncedValue(text.trim(), 250)
  const customers = useMyCustomers(search)

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-bold">{isAdmin ? 'Clientes (todas las carteras)' : 'Mis clientes'}</h1>
        {customers.data && (
          <p className="text-sm text-muted-foreground">
            {customers.data.length} {customers.data.length === 1 ? 'cliente' : 'clientes'}
            {search && ` para "${search}"`}
          </p>
        )}
      </div>

      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          inputMode="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Buscar kiosco"
          aria-label="Buscar cliente"
          className="h-14 w-full rounded-xl border bg-card pr-4 pl-12 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40"
        />
      </div>

      {customers.isPending ? (
        <div className="grid gap-2">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      ) : customers.isError ? (
        <ErrorCard message="No se pudieron cargar tus clientes. Revisá la señal." onRetry={() => void customers.refetch()} />
      ) : customers.data.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center text-muted-foreground">
          <StoreIcon className="size-8" />
          {search ? `No hay clientes con "${search}".` : 'Todavía no tenés clientes asignados. Pedíselos a la oficina.'}
        </div>
      ) : (
        <ul className={cn('grid gap-2', customers.isPlaceholderData && 'opacity-60')}>
          {customers.data.map((c) => (
            <li key={c.id} className="flex min-h-16 items-center gap-3 rounded-xl border bg-card px-4 py-3 shadow-xs">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
                <StoreIcon className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{c.businessName}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {c.code}
                  {isAdmin && ` · ${c.salespersonName ?? 'Sin asignar'}`}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="text-center text-xs text-muted-foreground">Tomar pedidos desde acá llega en la Fase 4.</p>
    </div>
  )
}
