import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangleIcon,
  CheckIcon,
  MinusIcon,
  PackageSearchIcon,
  PlusIcon,
  SearchIcon,
  StoreIcon,
  Trash2Icon,
  WifiOffIcon,
  XIcon,
} from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { PAYMENT_CONDITION_LABELS, PAYMENT_CONDITIONS, type SalesCatalogItemDto } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { StockBadge } from '@/components/ui/stock-badge'
import { Textarea } from '@/components/ui/textarea'
import { useOnlineStatus } from '@/lib/use-online-status'
import { cn, formatBulks, formatDateTime, formatMoney, formatNumber } from '@/lib/utils'
import {
  addToCart,
  applyConflictIssues,
  cartBulks,
  cartTotal,
  lineSubtotal,
  MAX_QUANTITY,
  setQuantity,
  type CartLine,
  type OrderDraft,
} from './offline/cart'
import { filterCatalog, filterCustomers, offlineKeys, useOfflineCatalog, useOfflineCustomers } from './offline/offline-cache'
import { orderQueue, sendQueuedOrder, type QueuedOrder } from './offline/order-queue'

export interface OrderCartPaths {
  /** Detalle del pedido confirmado (remito). */
  order: (id: string) => string
  /** Revisión de un pedido devuelto por el servidor. */
  review: (id: string) => string
  /** Listado (pendientes + enviados). */
  list: string
}

interface Props {
  variant: 'mobile' | 'desktop'
  mode: 'new' | 'review'
  initial: OrderDraft
  /** Pedido de la cola que se está revisando (modo review). */
  queued?: QueuedOrder
  initialNotices?: string[]
  paths: OrderCartPaths
  /** Se llama en cada cambio (el modo "nuevo" guarda el borrador en el celular). */
  onDraftChange?: (draft: OrderDraft) => void
  /** El pedido ya quedó a salvo en la cola: el modo "nuevo" borra el borrador. */
  onQueued?: () => Promise<void> | void
  onReset?: () => void
}

/** Si el catálogo (más nuevo) tiene otro precio, el renglón toma el nuevo y se avisa. */
function syncPrices(lines: CartLine[], catalog: Map<string, SalesCatalogItemDto>) {
  const notices: string[] = []
  let changed = false
  const next = lines.map((l) => {
    const item = catalog.get(l.productId)
    if (!item || item.presentationId !== l.presentationId || item.price === l.unitPrice) return l
    changed = true
    notices.push(`${l.name} cambió de precio: antes ${formatMoney(l.unitPrice)}, ahora ${formatMoney(item.price)}.`)
    return { ...l, unitPrice: item.price }
  })
  return { lines: changed ? next : lines, notices }
}

/**
 * Armado del pedido. Funciona SIN SEÑAL con el catálogo y la cartera guardados en el celular.
 * Al confirmar, el pedido entra a la cola offline y se intenta enviar en el momento:
 *  - confirmado => remito;
 *  - cambió precio/stock => vuelve para revisar (con el detalle de cada cambio);
 *  - sin señal => queda guardado y se envía solo.
 */
export function OrderCart({ variant, mode, initial, queued, initialNotices = [], paths, onDraftChange, onQueued, onReset }: Props) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const online = useOnlineStatus()
  const catalog = useOfflineCatalog()
  const [draft, setDraft] = useState(initial)
  const [notices, setNotices] = useState(initialNotices)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const desktop = variant === 'desktop'

  const catalogById = useMemo(() => new Map((catalog.data?.data.items ?? []).map((p) => [p.id, p])), [catalog.data])

  useEffect(() => {
    onDraftChange?.(draft)
  }, [draft, onDraftChange])

  // Catálogo recién bajado con otros precios => el borrador se actualiza (y se avisa) ANTES de confirmar.
  // Solo con datos frescos del servidor y en un pedido nuevo: en la revisión mandan los precios que
  // devolvió el servidor (una copia vieja del catálogo podría pisarlos).
  const linesRef = useRef(draft.lines)
  useEffect(() => {
    linesRef.current = draft.lines
  }, [draft.lines])
  const freshCatalog = mode === 'new' && catalog.data && !catalog.data.fromCache
  useEffect(() => {
    if (!freshCatalog || catalogById.size === 0) return
    const { lines, notices: priceNotices } = syncPrices(linesRef.current, catalogById)
    if (lines === linesRef.current) return
    setDraft((d) => ({ ...d, lines }))
    setNotices((n) => [...n, ...priceNotices])
  }, [catalogById, freshCatalog])

  const total = cartTotal(draft.lines)
  const bulks = cartBulks(draft.lines)
  const canConfirm = !!draft.customer && draft.lines.length > 0 && !sending

  const update = (changes: Partial<OrderDraft>) => setDraft((d) => ({ ...d, ...changes }))

  async function confirm() {
    if (!user || !draft.customer) return
    setConfirmOpen(false)
    const now = new Date().toISOString()
    const item: QueuedOrder = {
      id: draft.orderId,
      userId: user.id,
      customer: draft.customer,
      paymentCondition: draft.paymentCondition,
      notes: draft.notes.trim() || null,
      lines: draft.lines,
      // Al revisar un pedido devuelto se conserva la hora original en que se tomó.
      orderedAt: queued?.orderedAt ?? now,
      takenOffline: (queued?.takenOffline ?? false) || !navigator.onLine,
      status: 'pending',
      attempts: queued?.attempts ?? 0,
      queuedAt: queued?.queuedAt ?? now,
      lastAttemptAt: null,
      error: null,
      errorCode: null,
      issues: null,
    }

    // 1) Primero a salvo en el celular. Pase lo que pase con la red, el pedido no se pierde.
    await orderQueue.enqueue(item)
    await onQueued?.()

    if (!navigator.onLine) {
      toast.info('Sin señal: el pedido quedó guardado y se envía solo cuando vuelva.')
      void navigate(paths.list)
      return
    }

    // 2) Con señal, se envía ya y se espera la respuesta del servidor (que tiene la última palabra).
    setSending(true)
    const result = await sendQueuedOrder(item.id)
    setSending(false)

    switch (result.kind) {
      case 'synced':
        toast.success(`Pedido confirmado · ${result.order.deliveryNote?.number ?? ''}`)
        void navigate(paths.order(item.id), { replace: true })
        break
      case 'conflict': {
        void queryClient.invalidateQueries({ queryKey: offlineKeys.catalog })
        toast.warning('Cambiaron precios o stock. Revisá el pedido y confirmalo de nuevo.')
        if (mode === 'new') {
          void navigate(paths.review(item.id), { replace: true })
        } else {
          const applied = applyConflictIssues(draft.lines, result.issues)
          setDraft((d) => ({ ...d, lines: applied.lines }))
          setNotices(applied.notices)
        }
        break
      }
      case 'rejected':
        toast.error(result.message)
        if (mode === 'new') void navigate(paths.review(item.id), { replace: true })
        else setNotices([result.message])
        break
      case 'offline':
        toast.info('No se pudo enviar ahora: el pedido quedó guardado y se reintenta solo.')
        void navigate(paths.list)
        break
    }
  }

  return (
    <div className={cn('grid gap-5', !desktop && 'pb-24')}>
      {mode === 'review' && (
        <div role="alert" className="grid gap-2 rounded-xl border border-warning bg-warning/15 p-4 text-sm">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangleIcon className="size-5 shrink-0" />
            {queued?.status === 'rejected' ? 'El pedido fue rechazado' : 'Este pedido no se confirmó: algo cambió'}
          </p>
          {notices.length > 0 ? (
            <ul className="grid list-disc gap-1 pl-5">
              {notices.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          ) : (
            <p>Revisalo y confirmalo de nuevo.</p>
          )}
          <p className="text-muted-foreground">Revisá el total nuevo y volvé a confirmar. Nada se descontó todavía.</p>
        </div>
      )}
      {mode === 'new' && notices.length > 0 && (
        <div role="status" className="grid gap-1 rounded-xl border border-warning bg-warning/15 p-3 text-sm">
          {notices.map((n, i) => (
            <p key={i}>{n}</p>
          ))}
          <button type="button" className="justify-self-start text-xs font-medium underline" onClick={() => setNotices([])}>
            Entendido
          </button>
        </div>
      )}

      <CustomerSection
        userId={user?.id}
        customer={draft.customer}
        onChange={(customer) => update({ customer })}
        large={!desktop}
      />

      {draft.customer && (
        <>
          <ProductAdder
            catalog={catalog.data?.data.items}
            loading={catalog.isPending}
            savedAt={catalog.data?.fromCache ? catalog.data.savedAt : undefined}
            failed={catalog.isError}
            lines={draft.lines}
            onAdd={(p, qty) => update({ lines: addToCart(draft.lines, p, qty) })}
            large={!desktop}
          />

          <CartLines
            lines={draft.lines}
            catalog={catalogById}
            stockAt={catalog.data?.data.generatedAt}
            onQuantity={(presentationId, qty) => update({ lines: setQuantity(draft.lines, presentationId, qty) })}
          />

          {draft.lines.length > 0 && (
            <section className="grid gap-3" aria-label="Condición y observaciones">
              <div>
                <p className="mb-2 text-sm font-medium">Condición de venta</p>
                <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Condición de venta">
                  {PAYMENT_CONDITIONS.map((pc) => (
                    <button
                      key={pc}
                      type="button"
                      role="radio"
                      aria-checked={draft.paymentCondition === pc}
                      onClick={() => update({ paymentCondition: pc })}
                      className={cn(
                        'rounded-lg border px-2 text-sm font-medium transition-colors',
                        desktop ? 'h-10' : 'h-12',
                        draft.paymentCondition === pc ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-accent',
                      )}
                    >
                      {PAYMENT_CONDITION_LABELS[pc]}
                    </button>
                  ))}
                </div>
              </div>
              <label className="grid gap-2 text-sm font-medium">
                Observaciones
                <Textarea
                  value={draft.notes}
                  maxLength={500}
                  onChange={(e) => update({ notes: e.target.value })}
                  placeholder="Ej: entregar a la tarde"
                  rows={2}
                />
              </label>
            </section>
          )}
        </>
      )}

      {/* Barra de confirmación: fija arriba de la navegación en el celular */}
      <div
        className={cn(
          'z-20 border bg-card/95 p-3 shadow-lg backdrop-blur',
          desktop
            ? 'sticky bottom-4 rounded-xl'
            : 'fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] border-x-0 border-b-0',
        )}
      >
        <div className={cn('mx-auto flex items-center gap-3', !desktop && 'max-w-xl')}>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">
              {formatNumber(bulks)} {bulks === 1 ? 'bulto' : 'bultos'}
              {!online && (
                <span className="ml-2 inline-flex items-center gap-1 text-warning-foreground">
                  <WifiOffIcon className="size-3" /> sin señal
                </span>
              )}
            </p>
            <p className="text-xl font-bold tabular-nums" aria-label="Total del pedido">
              {formatMoney(total)}
            </p>
          </div>
          {mode === 'new' && draft.lines.length > 0 && onReset && (
            <Button variant="ghost" size={desktop ? 'default' : 'lg'} onClick={onReset} aria-label="Vaciar pedido">
              <Trash2Icon />
            </Button>
          )}
          <Button size={desktop ? 'lg' : 'xl'} disabled={!canConfirm} onClick={() => setConfirmOpen(true)}>
            <CheckIcon /> {sending ? 'Enviando…' : 'Confirmar'}
          </Button>
        </div>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Confirmar el pedido?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="grid gap-1 text-sm">
                <span className="text-base font-semibold text-foreground">{draft.customer?.businessName}</span>
                <span>
                  {formatNumber(bulks)} {bulks === 1 ? 'bulto' : 'bultos'} · {PAYMENT_CONDITION_LABELS[draft.paymentCondition]}
                </span>
                <span className="text-2xl font-bold text-foreground tabular-nums">{formatMoney(total)}</span>
                {!online && (
                  <span className="mt-2 rounded-md bg-warning/20 p-2 text-warning-foreground">
                    Estás sin señal: se guarda en el celular y se envía solo cuando vuelva. Si mientras tanto cambia el
                    precio o el stock, te avisamos para ajustarlo.
                  </span>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <Button onClick={() => void confirm()} size={desktop ? 'default' : 'lg'}>
              <CheckIcon /> Confirmar pedido
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// ------------------------------------------------------------------------------------------------

function CustomerSection({
  userId,
  customer,
  onChange,
  large,
}: {
  userId: string | undefined
  customer: OrderDraft['customer']
  onChange: (customer: OrderDraft['customer']) => void
  large: boolean
}) {
  const customers = useOfflineCustomers(userId)
  const [text, setText] = useState('')
  const list = useMemo(() => filterCustomers(customers.data?.data ?? [], text).slice(0, 40), [customers.data, text])

  if (customer)
    return (
      <section aria-label="Cliente" className="flex items-center gap-3 rounded-xl border bg-card p-3 shadow-xs">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <StoreIcon className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted-foreground">Cliente</p>
          <p className="truncate font-semibold">{customer.businessName}</p>
          <p className="text-xs text-muted-foreground">{customer.code}</p>
        </div>
        <Button variant="outline" size={large ? 'lg' : 'default'} onClick={() => onChange(null)}>
          Cambiar
        </Button>
      </section>
    )

  return (
    <section aria-label="Elegir cliente" className="grid gap-3">
      <h2 className="text-lg font-semibold">¿A qué cliente?</h2>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Buscar cliente"
          aria-label="Buscar cliente"
          className={cn(
            'w-full rounded-xl border bg-card pr-4 pl-12 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40',
            large ? 'h-14' : 'h-11',
          )}
        />
      </div>
      {customers.data?.fromCache && (
        <p className="text-xs text-muted-foreground">Clientes guardados el {formatDateTime(customers.data.savedAt)} (sin señal).</p>
      )}
      {customers.isPending ? (
        <div className="grid gap-2">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : customers.isError ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          No hay clientes guardados en este dispositivo. Conectate una vez para descargarlos.
        </p>
      ) : list.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
          {text ? `No hay clientes con "${text}".` : 'No tenés clientes asignados.'}
        </p>
      ) : (
        <ul className="grid gap-2">
          {list.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => onChange({ id: c.id, code: c.code, businessName: c.businessName })}
                className={cn(
                  'flex w-full items-center gap-3 rounded-xl border bg-card px-4 text-left shadow-xs transition-colors hover:bg-accent',
                  large ? 'min-h-16 py-3' : 'min-h-12 py-2',
                )}
              >
                <StoreIcon className="size-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.businessName}</span>
                  <span className="block text-xs text-muted-foreground">
                    {c.code}
                    {c.salespersonName && ` · ${c.salespersonName}`}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function ProductAdder({
  catalog,
  loading,
  failed,
  savedAt,
  lines,
  onAdd,
  large,
}: {
  catalog: SalesCatalogItemDto[] | undefined
  loading: boolean
  failed: boolean
  savedAt: string | undefined
  lines: CartLine[]
  onAdd: (product: SalesCatalogItemDto, quantity: number) => void
  large: boolean
}) {
  const [text, setText] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const results = useMemo(() => (text.trim() ? filterCatalog(catalog ?? [], text, undefined, 15) : []), [catalog, text])
  const inCart = useMemo(() => new Map(lines.map((l) => [l.productId, l.quantity])), [lines])

  // Escáner: EAN + Enter agrega 1 bulto y limpia para el próximo.
  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const [only] = results
    if (results.length === 1 && only) {
      onAdd(only, 1)
      if (/^\d{8,}$/.test(text.trim())) setText('')
    }
  }

  return (
    <section aria-label="Agregar productos" className="grid gap-2">
      <div className="relative">
        <PackageSearchIcon className="pointer-events-none absolute top-1/2 left-4 size-6 -translate-y-1/2 text-muted-foreground" />
        <input
          ref={inputRef}
          type="search"
          inputMode="search"
          enterKeyHint="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Agregar producto (nombre o código)"
          aria-label="Agregar producto"
          className={cn(
            'w-full rounded-xl border bg-card pr-12 pl-13 text-base shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40 [&::-webkit-search-cancel-button]:hidden',
            large ? 'h-14' : 'h-11',
          )}
        />
        {text && (
          <button
            type="button"
            onClick={() => (setText(''), inputRef.current?.focus())}
            aria-label="Borrar búsqueda"
            className="absolute top-1/2 right-2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
          >
            <XIcon className="size-5" />
          </button>
        )}
      </div>
      {savedAt && (
        <p className="text-xs text-muted-foreground">
          Sin señal: precios y stock guardados el {formatDateTime(savedAt)}. Se confirman al enviar.
        </p>
      )}
      {failed && !catalog && (
        <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">
          No hay catálogo guardado en este dispositivo. Conectate una vez para descargarlo.
        </p>
      )}
      {text.trim() && (
        loading ? (
          <Skeleton className="h-16 w-full rounded-xl" />
        ) : results.length === 0 ? (
          <p className="p-3 text-center text-sm text-muted-foreground">No encontramos "{text.trim()}".</p>
        ) : (
          <ul className="grid gap-2" aria-label="Resultados">
            {results.map((p) => {
              const qty = inCart.get(p.id)
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => onAdd(p, 1)}
                    aria-label={`Agregar ${p.name}`}
                    className="flex w-full items-center gap-3 rounded-xl border bg-card p-3 text-left shadow-xs transition-colors hover:bg-accent active:scale-[0.99]"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block leading-tight font-semibold">{p.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[p.brand, p.code, `${p.presentationName} x ${p.unitsPerBulk}`].filter(Boolean).join(' · ')}
                      </span>
                      <StockBadge stock={p.stock} showQuantity className="mt-1" />
                    </span>
                    <span className="text-right">
                      <span className="block font-bold tabular-nums">{formatMoney(p.price)}</span>
                      {qty ? (
                        <span className="text-xs font-medium text-primary">En el pedido: {qty}</span>
                      ) : null}
                    </span>
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <PlusIcon className="size-6" />
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )
      )}
    </section>
  )
}

function CartLines({
  lines,
  catalog,
  stockAt,
  onQuantity,
}: {
  lines: CartLine[]
  catalog: Map<string, SalesCatalogItemDto>
  stockAt: string | undefined
  onQuantity: (presentationId: string, quantity: number) => void
}) {
  if (lines.length === 0)
    return (
      <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
        Buscá productos y tocalos para sumarlos al pedido.
      </p>
    )

  return (
    <section aria-label="Productos del pedido" className="grid gap-2">
      <h2 className="text-sm font-medium text-muted-foreground">
        Pedido ({lines.length} {lines.length === 1 ? 'producto' : 'productos'})
      </h2>
      <ul className="grid gap-2">
        {lines.map((l) => {
          const item = catalog.get(l.productId)
          const shortStock = item && item.stock.bulks < l.quantity
          return (
            <li key={l.presentationId} className="rounded-xl border bg-card p-3 shadow-xs">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="leading-tight font-semibold">{l.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {l.code} · {formatMoney(l.unitPrice)} por {l.presentationName.toLowerCase()} x {l.unitsPerBulk}
                  </p>
                </div>
                <p className="font-semibold tabular-nums">{formatMoney(lineSubtotal(l))}</p>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  className="size-11"
                  onClick={() => onQuantity(l.presentationId, l.quantity - 1)}
                  aria-label={l.quantity === 1 ? `Quitar ${l.name}` : `Restar un bulto de ${l.name}`}
                >
                  {l.quantity === 1 ? <Trash2Icon className="size-5" /> : <MinusIcon className="size-5" />}
                </Button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_QUANTITY}
                  value={l.quantity}
                  onChange={(e) => {
                    const value = Number(e.target.value)
                    if (e.target.value !== '' && value > 0) onQuantity(l.presentationId, value)
                  }}
                  onFocus={(e) => e.target.select()}
                  aria-label={`Bultos de ${l.name}`}
                  className="h-11 w-20 rounded-md border bg-card text-center text-lg font-semibold tabular-nums outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40"
                />
                <Button
                  variant="outline"
                  size="icon"
                  className="size-11"
                  onClick={() => onQuantity(l.presentationId, l.quantity + 1)}
                  aria-label={`Sumar un bulto de ${l.name}`}
                >
                  <PlusIcon className="size-5" />
                </Button>
                <span className="ml-auto text-xs text-muted-foreground">{l.quantity === 1 ? 'bulto' : 'bultos'}</span>
              </div>
              {!item ? (
                <p className="mt-2 flex items-center gap-1 text-xs font-medium text-destructive">
                  <AlertTriangleIcon className="size-3.5" /> No figura en el catálogo: puede haberse dado de baja.
                </p>
              ) : shortStock ? (
                <p className="mt-2 flex items-center gap-1 text-xs font-medium text-warning-foreground">
                  <AlertTriangleIcon className="size-3.5" />
                  Hay {item.stock.bulks > 0 ? formatBulks(item.stock.bulks) : 'sin stock'}
                  {stockAt && ` (al ${formatDateTime(stockAt)})`}. El servidor confirma al enviar.
                </p>
              ) : null}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
