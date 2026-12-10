import { useMemo, useState } from 'react'
import { SearchIcon, ShoppingCartIcon, StoreIcon } from 'lucide-react'
import { Link } from 'react-router'
import { useAuth } from '@/auth/auth-context'
import { ErrorCard } from '@/components/layout/PageStates'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDateTime } from '@/lib/utils'
import { filterCustomers, useOfflineCustomers } from './offline/offline-cache'

/** Cartera del preventista (el Admin ve todas, con el preventista de cada uno). Funciona sin señal. */
export function SalesCustomersPage() {
  const { user, hasRole } = useAuth()
  const isAdmin = hasRole('Admin')
  const [text, setText] = useState('')
  const customers = useOfflineCustomers(user?.id)
  const list = useMemo(() => filterCustomers(customers.data?.data ?? [], text), [customers.data, text])
  const search = text.trim()

  return (
    <div className="grid gap-4">
      <div>
        <h1 className="text-2xl font-bold">{isAdmin ? 'Clientes (todas las carteras)' : 'Mis clientes'}</h1>
        {customers.data && (
          <p className="text-sm text-muted-foreground">
            {list.length} {list.length === 1 ? 'cliente' : 'clientes'}
            {search && ` para "${search}"`}
            {customers.data.fromCache && ` · guardados el ${formatDateTime(customers.data.savedAt)}`}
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
      ) : list.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center text-muted-foreground">
          <StoreIcon className="size-8" />
          {search ? `No hay clientes con "${search}".` : 'Todavía no tenés clientes asignados. Pedíselos a la oficina.'}
        </div>
      ) : (
        <ul className="grid gap-2">
          {list.map((c) => (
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
              <Button variant="outline" size="lg" asChild>
                <Link to={`/preventa/pedido?cliente=${c.id}`} aria-label={`Tomar pedido a ${c.businessName}`}>
                  <ShoppingCartIcon /> Pedido
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
