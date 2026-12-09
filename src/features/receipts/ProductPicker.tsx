import { useId, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2Icon, ScanBarcodeIcon } from 'lucide-react'
import type { ProductDto } from '@/api/types'
import { Input } from '@/components/ui/input'
import { StockBadge } from '@/components/ui/stock-badge'
import { productListOptions, useProducts } from '@/features/catalog/api'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { cn } from '@/lib/utils'

const looksLikeBarcode = (v: string) => /^\d{8,14}$/.test(v)

interface Props {
  onPick: (product: ProductDto) => void
  autoFocus?: boolean
}

/**
 * Buscador de productos para cargar renglones. Pensado para el escáner de código de barras:
 * el escáner "tipea" el EAN + Enter y, si hay un único producto con ese código, se agrega solo.
 */
export function ProductPicker({ onPick, autoFocus }: Props) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const [resolving, setResolving] = useState(false)
  const queryClient = useQueryClient()
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)

  const term = text.trim()
  // El escáner es instantáneo: con un EAN no esperamos el debounce.
  const debounced = useDebouncedValue(term, 200)
  const search = looksLikeBarcode(term) ? term : debounced
  const filtersFor = (value: string) => ({ search: value, isActive: true, pageSize: 8 })
  const results = useProducts(filtersFor(search), search.length > 0)
  const items = search === term ? (results.data?.items ?? []) : []

  const pick = (product: ProductDto) => {
    onPick(product)
    setText('')
    setOpen(false)
    setHighlight(0)
    inputRef.current?.focus()
  }

  /**
   * Enter: si los resultados ya están, elige el resaltado. Si no (el escáner tipea + Enter en milisegundos),
   * busca ya mismo ese texto y, si hay un único producto o es un código de barras, lo agrega.
   */
  const resolveEnter = async () => {
    if (items.length > 0 && !results.isFetching && search === term) {
      const chosen = items[Math.min(highlight, items.length - 1)]
      if (chosen) pick(chosen)
      return
    }
    setResolving(true)
    try {
      const page = await queryClient.fetchQuery(productListOptions(filtersFor(term)))
      const first = page.items[0]
      if (first && (page.items.length === 1 || looksLikeBarcode(term))) pick(first)
      else setOpen(true)
    } catch {
      // sin señal / error: la lista muestra el estado y se puede reintentar
    } finally {
      setResolving(false)
    }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setHighlight((h) => Math.min(h + 1, Math.max(items.length - 1, 0)))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight((h) => Math.max(h - 1, 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (term && !resolving) void resolveEnter()
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  const showList = open && term.length > 0

  return (
    <div className="relative">
      <ScanBarcodeIcon className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={inputRef}
        autoFocus={autoFocus}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label="Agregar producto"
        placeholder="Escaneá o buscá un producto para agregarlo"
        className="h-12 pl-10 text-base"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setOpen(true)
          setHighlight(0)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKeyDown}
      />
      {(results.isFetching || resolving) && term && (
        <Loader2Icon className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
      )}
      {showList && (
        <ul id={listId} role="listbox" className="absolute inset-x-0 top-full z-40 mt-1 max-h-80 overflow-y-auto rounded-md border bg-popover p-1 shadow-lg">
          {items.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted-foreground">
              {results.isFetching || search !== term ? 'Buscando…' : `No hay productos activos que coincidan con "${term}".`}
            </li>
          ) : (
            items.map((p, i) => (
              <li
                key={p.id}
                role="option"
                aria-selected={i === highlight}
                className={cn('flex cursor-pointer items-center gap-3 rounded-sm px-3 py-2', i === highlight && 'bg-accent')}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHighlight(i)}
                onClick={() => pick(p)}
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{p.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {p.code} · {p.presentationName} x {p.unitsPerBulk}
                    {p.barcode && ` · ${p.barcode}`}
                  </div>
                </div>
                <StockBadge stock={p.stock} showQuantity className="text-xs" />
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  )
}
