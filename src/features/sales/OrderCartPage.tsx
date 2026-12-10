import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeftIcon, CloudUploadIcon } from 'lucide-react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useAuth } from '@/auth/auth-context'
import { PageHeader } from '@/components/layout/PageStates'
import { PageLoading } from '@/components/layout/PageLoading'
import { Button } from '@/components/ui/button'
import { uuidv7 } from '@/lib/uuid'
import { applyConflictIssues, type OrderDraft } from './offline/cart'
import { draftStore, useOfflineCustomers } from './offline/offline-cache'
import { orderQueue, type QueuedOrder } from './offline/order-queue'
import { OrderCart } from './OrderCart'
import { ORDER_PATHS } from './order-paths'
import { DiscardQueuedOrderButton } from './PendingOrders'

type Variant = 'mobile' | 'desktop'

const newDraft = (): OrderDraft => ({
  orderId: uuidv7(),
  customer: null,
  paymentCondition: 'Cash',
  notes: '',
  lines: [],
  startedAt: new Date().toISOString(),
})

/** /preventa/pedido (nuevo) y /preventa/pedido/:id (revisar uno devuelto por el servidor). */
export function OrderCartPage({ variant = 'mobile' }: { variant?: Variant }) {
  const { id } = useParams()
  return id ? <ReviewOrder key={id} id={id} variant={variant} /> : <NewOrder variant={variant} />
}

/** Página del Admin en la PC (mismo armado, layout de escritorio). */
export function DesktopOrderCartPage() {
  return <OrderCartPage variant="desktop" />
}

function Title({ variant, title, description }: { variant: Variant; title: string; description?: string }) {
  return variant === 'desktop' ? (
    <PageHeader title={title} description={description} />
  ) : (
    <div>
      <h1 className="text-2xl font-bold">{title}</h1>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
    </div>
  )
}

function NewOrder({ variant }: { variant: Variant }) {
  const { user } = useAuth()
  const [params] = useSearchParams()
  const preselectId = params.get('cliente')
  const customers = useOfflineCustomers(user?.id)
  const draftKey = `${user?.id}:${variant}`
  const [state, setState] = useState<{ draft: OrderDraft; version: number } | null>(null)
  const loaded = useRef(false)

  // Si viene de "Tomar pedido" en un cliente, esperamos la cartera para elegirlo de entrada.
  const customersReady = !preselectId || customers.isSuccess || customers.isError
  const customerList = customers.data?.data

  // El borrador sobrevive a cerrar la app: se retoma donde quedó.
  useEffect(() => {
    if (!customersReady || loaded.current) return
    loaded.current = true
    void draftStore.get<OrderDraft>(draftKey).then((saved) => {
      const draft = saved ?? newDraft()
      const c = preselectId ? customerList?.find((x) => x.id === preselectId) : undefined
      // Se respeta un pedido a medio armar para otro cliente (no se pisa).
      const keepCurrent = draft.customer && draft.customer.id !== c?.id && draft.lines.length > 0
      if (c && !keepCurrent) draft.customer = { id: c.id, code: c.code, businessName: c.businessName }
      setState({ draft, version: 0 })
    })
  }, [customersReady, customerList, draftKey, preselectId])

  const save = useCallback((draft: OrderDraft) => void draftStore.set(draftKey, draft), [draftKey])
  const clear = useCallback(() => draftStore.clear(draftKey), [draftKey])
  const reset = useCallback(() => {
    void draftStore.clear(draftKey)
    setState((s) => ({ draft: newDraft(), version: (s?.version ?? 0) + 1 }))
  }, [draftKey])

  if (!state) return <PageLoading />

  return (
    <div className="grid gap-4">
      <Title variant={variant} title="Nuevo pedido" description={variant === 'desktop' ? 'Pedido de mostrador o telefónico.' : undefined} />
      <OrderCart
        key={state.version}
        variant={variant}
        mode="new"
        initial={state.draft}
        paths={ORDER_PATHS[variant]}
        onDraftChange={save}
        onQueued={clear}
        onReset={reset}
      />
    </div>
  )
}

type ReviewState =
  | { kind: 'loading' }
  | { kind: 'missing' }
  | { kind: 'waiting'; item: QueuedOrder }
  | { kind: 'review'; item: QueuedOrder; draft: OrderDraft; notices: string[] }

function ReviewOrder({ id, variant }: { id: string; variant: Variant }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const paths = ORDER_PATHS[variant]
  const [state, setState] = useState<ReviewState>({ kind: 'loading' })

  useEffect(() => {
    let cancelled = false
    void orderQueue.get(id).then((item) => {
      if (cancelled) return
      if (!item || item.userId !== user?.id) return setState({ kind: 'missing' })
      // Un pendiente puede estar enviándose: no se edita (evita mandar una versión y confirmar otra).
      if (item.status === 'pending' || item.status === 'sending') return setState({ kind: 'waiting', item })
      const applied =
        item.status === 'conflict' && item.issues
          ? applyConflictIssues(item.lines, item.issues)
          : { lines: item.lines, notices: item.error ? [item.error] : [] }
      setState({
        kind: 'review',
        item,
        notices: applied.notices,
        draft: {
          orderId: item.id,
          customer: item.customer,
          paymentCondition: item.paymentCondition,
          notes: item.notes ?? '',
          lines: applied.lines,
          startedAt: item.orderedAt,
        },
      })
    })
    return () => {
      cancelled = true
    }
  }, [id, user?.id])

  // Ya no está en la cola: o se confirmó (=> remito) o se descartó.
  useEffect(() => {
    if (state.kind === 'missing') void navigate(paths.order(id), { replace: true })
  }, [state.kind, navigate, paths, id])

  if (state.kind === 'loading' || state.kind === 'missing') return <PageLoading />

  if (state.kind === 'waiting')
    return (
      <div className="grid gap-4">
        <Title variant={variant} title="Pedido sin enviar" />
        <div className="grid gap-3 rounded-xl border bg-card p-5 text-center">
          <CloudUploadIcon className="mx-auto size-10 text-warning-foreground" />
          <p>
            El pedido de <strong>{state.item.customer.businessName}</strong> está guardado y se envía solo cuando haya señal.
          </p>
          <Button variant="outline" asChild>
            <Link to={paths.list}>
              <ArrowLeftIcon /> Volver
            </Link>
          </Button>
        </div>
      </div>
    )

  return (
    <div className="grid gap-4">
      <div className="flex items-start justify-between gap-2">
        <Title variant={variant} title="Revisar pedido" description={state.item.customer.businessName} />
        <DiscardQueuedOrderButton item={state.item} onDiscarded={() => void navigate(paths.list, { replace: true })} />
      </div>
      <OrderCart
        variant={variant}
        mode="review"
        queued={state.item}
        initial={state.draft}
        initialNotices={state.notices}
        paths={paths}
      />
    </div>
  )
}
