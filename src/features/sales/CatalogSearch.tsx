import { useMemo, useState } from 'react'
import { PackageSearchIcon, SearchXIcon, XIcon } from 'lucide-react'
import { ErrorCard } from '@/components/layout/PageStates'
import { Skeleton } from '@/components/ui/skeleton'
import { StockBadge } from '@/components/ui/stock-badge'
import { cn, formatDateTime, formatMoney } from '@/lib/utils'
import { filterCatalog, useOfflineCatalog, useOfflineCategories } from './offline/offline-cache'

/**
 * Consulta de precios y stock para el preventista: una mano, resultados grandes, precio y semáforo.
 * Busca por palabras ("alf choc"), código interno o código de barras. Funciona SIN SEÑAL con el
 * catálogo guardado en el celular (se avisa de qué hora es la copia).
 */
export function CatalogSearch() {
  const [text, setText] = useState('')
  const [categoryId, setCategoryId] = useState<string | undefined>()
  const catalog = useOfflineCatalog()
  const categories = useOfflineCategories()
  const results = useMemo(
    () => filterCatalog(catalog.data?.data.items ?? [], text, categoryId, 40),
    [catalog.data, text, categoryId],
  )
  const search = text.trim()

  return (
    <section className="grid gap-3" aria-label="Productos">
      <div className="relative">
        <PackageSearchIcon className="pointer-events-none absolute top-1/2 left-4 size-6 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          inputMode="search"
          enterKeyHint="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Buscar producto por nombre o código"
          aria-label="Buscar producto"
          className="h-14 w-full rounded-xl border bg-card pr-12 pl-13 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40 [&::-webkit-search-cancel-button]:hidden"
        />
        {text && (
          <button type="button" onClick={() => setText('')} aria-label="Borrar búsqueda" className="absolute top-1/2 right-2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted">
            <XIcon className="size-5" />
          </button>
        )}
      </div>

      {categories.data && categories.data.data.length > 0 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Filtrar por categoría">
          {[{ id: undefined, name: 'Todo' }, ...categories.data.data].map((c) => (
            <button
              key={c.id ?? 'all'}
              type="button"
              aria-pressed={categoryId === c.id}
              onClick={() => setCategoryId(c.id)}
              className={cn(
                'h-10 shrink-0 rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors',
                categoryId === c.id ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-accent',
              )}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {catalog.data?.fromCache && (
        <p className="text-xs text-muted-foreground">Sin señal: precios y stock al {formatDateTime(catalog.data.savedAt)}.</p>
      )}

      {catalog.isPending ? (
        <div className="grid gap-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : catalog.isError ? (
        <ErrorCard message="No se pudo cargar el catálogo. Revisá la señal." onRetry={() => void catalog.refetch()} />
      ) : results.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed p-8 text-center text-muted-foreground">
          <SearchXIcon className="size-8" />
          {search ? `No encontramos "${search}".` : 'Todavía no hay productos cargados.'}
        </div>
      ) : (
        <ul className={cn('grid gap-2', catalog.isFetching && !catalog.data && 'opacity-60')}>
          {results.map((p) => (
            <li key={p.id} className="flex items-center gap-3 rounded-xl border bg-card p-3 shadow-xs">
              <div className="min-w-0 flex-1">
                <p className="leading-tight font-semibold">{p.name}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {[p.brand, p.code, `${p.presentationName} x ${p.unitsPerBulk}`].filter(Boolean).join(' · ')}
                </p>
                <StockBadge stock={p.stock} showQuantity className="mt-1" />
              </div>
              <div className="text-right">
                <p className="text-lg font-bold tabular-nums">{formatMoney(p.price)}</p>
                <p className="text-xs text-muted-foreground">por {p.presentationName.toLowerCase()}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
