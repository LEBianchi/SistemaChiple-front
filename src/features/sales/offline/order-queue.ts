import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { createStore, del, get, update } from 'idb-keyval'
import { getErrorMessage, isApiError } from '@/api/errors'
import { apiRequest } from '@/api/http'
import type { OrderConflictIssue, OrderDto, PaymentCondition } from '@/api/types'
import { toPlaceOrderRequest, type CartLine, type CustomerRef } from './cart'

/**
 * COLA OFFLINE de pedidos (IndexedDB). Todo pedido confirmado en el celular entra PRIMERO acá y
 * después se envía: si no hay señal (o se corta a mitad del envío) queda guardado y se reintenta solo.
 * Como el Id lo genera el celular, reenviar es seguro: el servidor no duplica la venta.
 *
 * Estados:
 *  - pending: esperando señal / próximo intento.
 *  - sending: enviándose (si la app se cerró en ese momento, se reintenta como pending).
 *  - conflict: el servidor lo rechazó porque cambió precio o stock => el preventista lo revisa y reenvía.
 *  - rejected: otro problema (cliente inactivo o de otra cartera, etc.) => revisar o descartar.
 * Los confirmados salen de la cola (pasan a "Pedidos enviados", que viene del servidor).
 */
export type QueuedOrderStatus = 'pending' | 'sending' | 'conflict' | 'rejected'

export interface QueuedOrder {
  id: string
  userId: string
  customer: CustomerRef
  paymentCondition: PaymentCondition
  notes: string | null
  lines: CartLine[]
  orderedAt: string
  /** true si se armó o se intentó mandar sin señal (queda registrado en el pedido). */
  takenOffline: boolean
  status: QueuedOrderStatus
  attempts: number
  queuedAt: string
  lastAttemptAt: string | null
  error: string | null
  errorCode: string | null
  issues: OrderConflictIssue[] | null
}

const queueDb = createStore('chiple-orders', 'queue')
const KEY = 'orders'

let snapshot: QueuedOrder[] = []
let loadPromise: Promise<void> | null = null
const listeners = new Set<() => void>()
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('chiple-order-queue') : null

function emit() {
  for (const listener of listeners) listener()
}

async function reload() {
  snapshot = (await get<QueuedOrder[]>(KEY, queueDb)) ?? []
  emit()
}

// Otra pestaña cambió la cola => releemos.
channel?.addEventListener('message', () => void reload())

async function mutate(fn: (items: QueuedOrder[]) => QueuedOrder[]) {
  let next: QueuedOrder[] = []
  await update<QueuedOrder[]>(KEY, (current) => (next = fn(current ?? [])), queueDb)
  snapshot = next
  emit()
  channel?.postMessage('changed')
}

export const orderQueue = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  getSnapshot: () => snapshot,
  /** Carga inicial desde IndexedDB (una sola vez). */
  ensureLoaded() {
    loadPromise ??= reload()
    return loadPromise
  },
  async all(): Promise<QueuedOrder[]> {
    await reload()
    return snapshot
  },
  async get(id: string) {
    return (await orderQueue.all()).find((o) => o.id === id)
  },
  /** Alta o reemplazo (mismo Id) de un pedido en la cola. */
  enqueue: (order: QueuedOrder) => mutate((items) => [...items.filter((i) => i.id !== order.id), order]),
  patch: (id: string, changes: Partial<QueuedOrder>) =>
    mutate((items) => items.map((i) => (i.id === id ? { ...i, ...changes } : i))),
  remove: (id: string) => mutate((items) => items.filter((i) => i.id !== id)),
  /** Solo para tests. */
  async reset() {
    await del(KEY, queueDb)
    snapshot = []
    loadPromise = null
    emit()
  },
}

/** Cola del usuario (más viejos primero), reactiva entre componentes y pestañas. */
export function useOrderQueue(userId: string | undefined): QueuedOrder[] {
  const items = useSyncExternalStore(orderQueue.subscribe, orderQueue.getSnapshot, orderQueue.getSnapshot)
  useEffect(() => {
    void orderQueue.ensureLoaded()
  }, [])
  return useMemo(
    () => items.filter((i) => i.userId === userId).sort((a, b) => a.queuedAt.localeCompare(b.queuedAt)),
    [items, userId],
  )
}

// ------------------------------------------------------------------------------------------------
// Sincronización
// ------------------------------------------------------------------------------------------------

export type SendResult =
  | { kind: 'synced'; order: OrderDto }
  | { kind: 'conflict'; issues: OrderConflictIssue[] }
  | { kind: 'rejected'; message: string; code: string }
  | { kind: 'offline' }

export interface SyncedEvent {
  queued: QueuedOrder
  order: OrderDto
  /** true si lo mandó la sincronización automática (y no la pantalla del pedido que está esperando). */
  background: boolean
}

const syncListeners = new Set<(event: SyncedEvent) => void>()
export function onOrderSynced(listener: (event: SyncedEvent) => void) {
  syncListeners.add(listener)
  return () => void syncListeners.delete(listener)
}

/** Sin señal, server caído, demasiados intentos o sesión por renovar: se reintenta más tarde. */
const isRetryable = (error: unknown) =>
  !isApiError(error) || error.isNetworkError || error.status >= 500 || error.status === 429 || error.status === 401

/**
 * Últimos confirmados (en memoria). Si la sincronización automática justo mandó el pedido que la pantalla
 * iba a enviar, la pantalla igual recibe el remito en vez de "ya no está en la cola".
 */
const recentlySynced = new Map<string, OrderDto>()
function rememberSynced(order: OrderDto) {
  recentlySynced.set(order.id, order)
  if (recentlySynced.size > 50) recentlySynced.delete(recentlySynced.keys().next().value as string)
}

async function sendOne(item: QueuedOrder, background: boolean): Promise<SendResult> {
  await orderQueue.patch(item.id, { status: 'sending', lastAttemptAt: new Date().toISOString() })
  try {
    const order = await apiRequest<OrderDto>('/api/sales/orders', {
      method: 'POST',
      body: toPlaceOrderRequest({ ...item, orderId: item.id }),
    })
    await orderQueue.remove(item.id)
    rememberSynced(order)
    for (const listener of syncListeners) listener({ queued: item, order, background })
    return { kind: 'synced', order }
  } catch (error) {
    if (isRetryable(error)) {
      await orderQueue.patch(item.id, {
        status: 'pending',
        attempts: item.attempts + 1,
        takenOffline: item.takenOffline || (isApiError(error) && error.isNetworkError),
      })
      return { kind: 'offline' }
    }
    if (isApiError(error) && error.code === 'order_conflict') {
      const issues = (error.problem.issues as OrderConflictIssue[] | undefined) ?? []
      await orderQueue.patch(item.id, { status: 'conflict', attempts: item.attempts + 1, issues, error: error.message, errorCode: error.code })
      return { kind: 'conflict', issues }
    }
    const message = getErrorMessage(error)
    const code = isApiError(error) ? error.code : 'unknown'
    await orderQueue.patch(item.id, { status: 'rejected', attempts: item.attempts + 1, error: message, errorCode: code, issues: null })
    return { kind: 'rejected', message, code }
  }
}

// Los envíos se hacen de a uno (cadena de promesas) y, entre pestañas, con Web Locks.
let chain: Promise<unknown> = Promise.resolve()
function serialize<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  const run = () => (locks ? locks.request('chiple-order-sync', task) : task())
  const result = chain.then(run, run)
  chain = result.catch(() => undefined)
  return result
}

/** Envía YA un pedido puntual (la pantalla del pedido espera el resultado). */
export function sendQueuedOrder(id: string): Promise<SendResult> {
  return serialize(async () => {
    const item = await orderQueue.get(id)
    if (!item) {
      const synced = recentlySynced.get(id)
      if (synced) return { kind: 'synced', order: synced } as const
      return { kind: 'rejected', message: 'El pedido ya no está en la cola.', code: 'not_queued' } as const
    }
    return sendOne(item, false)
  })
}

export interface SyncSummary {
  synced: number
  /** Pedidos que el servidor devolvió para revisar (conflicto o rechazo). */
  needsReview: number
  offline: boolean
}

let fullSync: Promise<SyncSummary> | null = null

/**
 * Envía todos los pendientes del usuario, del más viejo al más nuevo. Si no hay señal corta enseguida
 * (no tiene sentido seguir probando). Los conflictos/rechazos no frenan al resto.
 */
export function syncPendingOrders(userId: string) {
  fullSync ??= serialize(async () => {
    const items = (await orderQueue.all())
      .filter((i) => i.userId === userId && (i.status === 'pending' || i.status === 'sending'))
      .sort((a, b) => a.queuedAt.localeCompare(b.queuedAt))
    const summary: SyncSummary = { synced: 0, needsReview: 0, offline: false }
    for (const item of items) {
      const result = await sendOne(item, true)
      if (result.kind === 'offline') return { ...summary, offline: true }
      if (result.kind === 'synced') summary.synced++
      else summary.needsReview++
    }
    return summary
  }).finally(() => {
    fullSync = null
  })
  return fullSync
}

export const QUEUE_STATUS_LABELS: Record<QueuedOrderStatus, string> = {
  pending: 'Sin enviar',
  sending: 'Enviando…',
  conflict: 'Revisar: cambió precio o stock',
  rejected: 'Rechazado',
}

/**
 * Se puede descartar lo que el servidor devolvió (conflicto/rechazo) o, SIN señal, lo pendiente.
 * Con señal un pendiente puede estar enviándose en ese momento: no se toca (si hay que anularlo,
 * lo anula el Admin desde el back-office).
 */
export const canDiscard = (item: QueuedOrder, online: boolean) =>
  item.status === 'conflict' || item.status === 'rejected' || (item.status === 'pending' && !online)
