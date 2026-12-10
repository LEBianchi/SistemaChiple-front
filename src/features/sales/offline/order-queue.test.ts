import { describe, expect, it } from 'vitest'
import type { OrderDto, PlaceOrderRequest } from '@/api/types'
import { http, HttpResponse, problem, server } from '@/test/server'
import { onOrderSynced, orderQueue, sendQueuedOrder, syncPendingOrders, type QueuedOrder } from './order-queue'

const queued = (over: Partial<QueuedOrder> = {}): QueuedOrder => ({
  id: '019b0000-0000-7000-8000-000000000001', userId: 'u1',
  customer: { id: 'c1', code: 'C00001', businessName: 'Kiosco El Pibe' }, paymentCondition: 'Cash', notes: null,
  lines: [{ productId: 'p1', presentationId: 'pr1', code: 'P00001', name: 'Alfajor', presentationName: 'Bulto', unitsPerBulk: 24, unitPrice: 18_500, quantity: 2 }],
  orderedAt: '2026-12-10T12:00:00.000Z', takenOffline: false, status: 'pending', attempts: 0, queuedAt: '2026-12-10T12:00:00.000Z',
  lastAttemptAt: null, error: null, errorCode: null, issues: null, ...over,
})

const confirmed = (id: string, number = 'R 0001-00000001') =>
  ({ id, customerName: 'Kiosco El Pibe', deliveryNote: { number } }) as unknown as OrderDto

describe('cola offline de pedidos', () => {
  it('con señal: envía con el Id del celular y el precio visto, y lo saca de la cola', async () => {
    const sent: PlaceOrderRequest[] = []
    server.use(http.post('/api/sales/orders', async ({ request }) => {
      const body = (await request.json()) as PlaceOrderRequest
      sent.push(body)
      return HttpResponse.json(confirmed(body.id), { status: 201 })
    }))
    const events: string[] = []
    const off = onOrderSynced((e) => events.push(`${e.order.deliveryNote?.number}:${e.background}`))
    await orderQueue.enqueue(queued())

    const result = await sendQueuedOrder(queued().id)
    off()

    expect(result.kind).toBe('synced')
    expect(sent[0]).toMatchObject({ id: queued().id, customerId: 'c1', lines: [{ productId: 'p1', quantity: 2, expectedUnitPrice: 18_500 }] })
    expect(await orderQueue.all()).toEqual([])
    expect(events).toEqual(['R 0001-00000001:false'])
  })

  it('sin señal: queda pendiente, cuenta el intento y se marca como tomado sin señal', async () => {
    server.use(http.post('/api/sales/orders', () => HttpResponse.error()))
    await orderQueue.enqueue(queued())

    expect((await sendQueuedOrder(queued().id)).kind).toBe('offline')

    const [item] = await orderQueue.all()
    expect(item).toMatchObject({ status: 'pending', attempts: 1, takenOffline: true })
  })

  it('cambió precio o stock: queda "para revisar" con el detalle del servidor', async () => {
    const issues = [{ lineIndex: 0, productId: 'p1', presentationId: 'pr1', productName: 'Alfajor', reason: 'price_changed', expectedUnitPrice: 18_500, currentUnitPrice: 19_000, requestedQuantity: 2, availableQuantity: 10 }]
    server.use(http.post('/api/sales/orders', () =>
      HttpResponse.json({ status: 409, code: 'order_conflict', detail: 'El pedido cambió', issues }, { status: 409 })))
    await orderQueue.enqueue(queued())

    const result = await sendQueuedOrder(queued().id)

    expect(result).toEqual({ kind: 'conflict', issues })
    expect((await orderQueue.all())[0]).toMatchObject({ status: 'conflict', issues })
  })

  it('cliente inactivo: queda rechazado con el mensaje del servidor', async () => {
    server.use(http.post('/api/sales/orders', () => problem(422, 'customer_inactive', "El cliente 'Kiosco El Pibe' está inactivo.")))
    await orderQueue.enqueue(queued())

    const result = await sendQueuedOrder(queued().id)

    expect(result).toMatchObject({ kind: 'rejected', code: 'customer_inactive' })
    expect((await orderQueue.all())[0]).toMatchObject({ status: 'rejected', error: "El cliente 'Kiosco El Pibe' está inactivo." })
  })

  it('sincronización automática: manda en orden solo los del usuario, sigue tras un conflicto y corta si se va la señal', async () => {
    const order: string[] = []
    server.use(http.post('/api/sales/orders', async ({ request }) => {
      const { id } = (await request.json()) as PlaceOrderRequest
      order.push(id)
      if (id.endsWith('2')) return HttpResponse.json({ status: 409, code: 'order_conflict', issues: [] }, { status: 409 })
      if (id.endsWith('4')) return HttpResponse.error()
      return HttpResponse.json(confirmed(id), { status: 201 })
    }))
    const ids = [1, 2, 3, 4, 5].map((n) => `019b0000-0000-7000-8000-00000000000${n}`)
    for (const [i, id] of ids.entries()) await orderQueue.enqueue(queued({ id, queuedAt: `2026-12-10T12:0${i}:00.000Z` }))
    await orderQueue.enqueue(queued({ id: 'de-otro-usuario', userId: 'u2' }))

    const summary = await syncPendingOrders('u1')

    expect(order).toEqual(ids.slice(0, 4)) // el 5 no se intenta: no hay señal
    expect(summary).toEqual({ synced: 2, needsReview: 1, offline: true })
    const left = await orderQueue.all()
    expect(left.map((i) => [i.id.slice(-1), i.status])).toEqual([['2', 'conflict'], ['4', 'pending'], ['5', 'pending'], ['o', 'pending']])
  })

  it('dos envíos del mismo pedido a la vez no se pisan: sale UNA vez y ambos reciben el remito', async () => {
    let calls = 0
    server.use(http.post('/api/sales/orders', async ({ request }) => {
      calls++
      const { id } = (await request.json()) as PlaceOrderRequest
      return HttpResponse.json(confirmed(id), { status: 201 })
    }))
    await orderQueue.enqueue(queued())

    const [a, b] = await Promise.all([sendQueuedOrder(queued().id), sendQueuedOrder(queued().id)])

    expect(calls).toBe(1)
    expect(a.kind).toBe('synced')
    expect(b).toEqual(a)
  })
})
