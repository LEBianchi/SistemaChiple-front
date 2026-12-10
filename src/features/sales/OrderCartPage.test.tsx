import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { CustomerDto, OrderDto, PlaceOrderRequest, SalesCatalogItemDto } from '@/api/types'
import { tokenStore } from '@/auth/token-store'
import { renderApp } from '@/test/render-app'
import { authResponse, http, HttpResponse, server } from '@/test/server'
import { orderQueue } from './offline/order-queue'

const item = (over: Partial<SalesCatalogItemDto>): SalesCatalogItemDto => ({
  id: 'p1', code: 'P00001', name: 'Alfajor Triple Chocolate', brand: 'Guaymallén', categoryId: null, categoryName: null,
  presentationId: 'pr1', presentationName: 'Bulto', unitsPerBulk: 24, price: 18_500, barcode: '7790040000016',
  stock: { baseUnits: 240, bulks: 10, looseUnits: 0, status: 'Ok' }, ...over,
})
const alfajor = item({})
const chicle = item({ id: 'p2', code: 'P00002', name: 'Chicle Beldent Menta', brand: 'Beldent', presentationId: 'pr2', price: 11_900, barcode: null })
const kiosco: CustomerDto = { id: 'c1', code: 'C00001', businessName: 'Kiosco El Pibe', salespersonId: 'u1', salespersonName: null, isActive: true, rowVersion: 1, createdAt: '2026-12-01T00:00:00Z' }

function orderFrom(req: PlaceOrderRequest): OrderDto {
  const lines = req.lines.map((l, i) => {
    const p = [alfajor, chicle].find((x) => x.id === l.productId)!
    return { id: `l${i}`, productId: p.id, presentationId: p.presentationId, productCode: p.code, productName: p.name, presentationName: 'Bulto', unitsPerPresentation: p.unitsPerBulk, quantity: l.quantity, unitPrice: l.expectedUnitPrice, subtotal: l.quantity * l.expectedUnitPrice }
  })
  const total = lines.reduce((a, l) => a + l.subtotal, 0)
  return {
    id: req.id, status: 'Confirmed', source: req.takenOffline ? 'OfflineSync' : 'Online', customerId: kiosco.id, customerCode: kiosco.code,
    customerName: kiosco.businessName, salespersonId: 'u1', salespersonName: 'Juan Pérez', paymentCondition: req.paymentCondition ?? 'Cash',
    orderedAt: req.orderedAt, confirmedAt: new Date().toISOString(), cancelledAt: null, cancelledByName: null, cancellationReason: null,
    notes: req.notes, totalQuantity: lines.reduce((a, l) => a + l.quantity, 0), total, lines,
    deliveryNote: {
      id: 'dn1', number: 'R 0001-00000042', pointOfSale: 1, sequenceNumber: 42, issuedAt: new Date().toISOString(), customerCode: kiosco.code,
      customerName: kiosco.businessName, customerTaxId: null, customerAddress: null, salespersonName: 'Juan Pérez',
      paymentCondition: req.paymentCondition ?? 'Cash', total, isVoided: false, voidedAt: null, voidReason: null,
    },
  }
}

/** Preventista logueado + catálogo/cartera simulados. `respond` decide la respuesta a cada envío. */
async function setup(respond: (req: PlaceOrderRequest, attempt: number) => Response) {
  await tokenStore.setRefreshToken('refresh-0')
  const sent: PlaceOrderRequest[] = []
  const created = new Map<string, OrderDto>()
  server.use(
    http.post('/api/auth/refresh', () => HttpResponse.json(authResponse('1'))),
    http.get('/api/sales/catalog/snapshot', () => HttpResponse.json({ generatedAt: new Date().toISOString(), items: [alfajor, chicle] })),
    http.get('/api/sales/customers', () => HttpResponse.json([kiosco])),
    http.get('/api/categories', () => HttpResponse.json([])),
    http.get('/api/sales/orders', () => HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 20 })),
    http.get('/api/sales/orders/:id', ({ params }) => HttpResponse.json(created.get(params.id as string))),
    http.post('/api/sales/orders', async ({ request }) => {
      const body = (await request.json()) as PlaceOrderRequest
      sent.push(body)
      const response = respond(body, sent.length)
      if (response.status === 201) created.set(body.id, orderFrom(body))
      return response
    }),
  )
  return sent
}

const ok = (req: PlaceOrderRequest) => HttpResponse.json(orderFrom(req), { status: 201 })

async function armarPedido(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: /Kiosco El Pibe/ }))
  await user.type(screen.getByRole('searchbox', { name: 'Agregar producto' }), 'alf choc')
  await user.click(await screen.findByRole('button', { name: 'Agregar Alfajor Triple Chocolate' }))
  await user.click(screen.getByRole('button', { name: 'Sumar un bulto de Alfajor Triple Chocolate' }))
  expect(screen.getByLabelText('Bultos de Alfajor Triple Chocolate')).toHaveValue(2)
  expect(screen.getByLabelText('Total del pedido')).toHaveTextContent('37.000,00')
}

async function confirmar(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /Confirmar$/ }))
  const dialog = await screen.findByRole('alertdialog')
  await user.click(within(dialog).getByRole('button', { name: /Confirmar pedido/ }))
}

describe('Tomar pedido (preventa)', () => {
  it('arma el pedido, lo confirma y muestra el remito', async () => {
    const sent = await setup(ok)
    const user = userEvent.setup()
    const { router } = renderApp('/preventa/pedido')

    await armarPedido(user)
    await user.click(screen.getByRole('radio', { name: 'Cuenta corriente' }))
    await confirmar(user)

    await waitFor(() => expect(router.state.location.pathname).toBe(`/preventa/pedidos/${sent[0]?.id}`))
    expect(await screen.findByRole('article', { name: 'Remito R 0001-00000042' })).toBeInTheDocument()
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      customerId: 'c1', paymentCondition: 'CurrentAccount', takenOffline: false,
      lines: [{ productId: 'p1', presentationId: 'pr1', quantity: 2, expectedUnitPrice: 18_500 }],
    })
    expect(sent[0]?.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(await orderQueue.all()).toEqual([]) // confirmado => fuera de la cola
  })

  it('si cambió el precio vuelve para revisar con el total nuevo, y se reenvía con el MISMO Id', async () => {
    const sent = await setup((req, attempt) =>
      attempt === 1
        ? HttpResponse.json({
            status: 409, code: 'order_conflict', detail: 'El pedido cambió',
            issues: [{ lineIndex: 0, productId: 'p1', presentationId: 'pr1', productName: alfajor.name, reason: 'price_changed', expectedUnitPrice: 18_500, currentUnitPrice: 19_000, requestedQuantity: 2, availableQuantity: 10 }],
          }, { status: 409 })
        : ok(req),
    )
    const user = userEvent.setup()
    const { router } = renderApp('/preventa/pedido')

    await armarPedido(user)
    await confirmar(user)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Este pedido no se confirmó')
    expect(alert).toHaveTextContent(/cambió de precio: antes \$\s?18\.500,00, ahora \$\s?19\.000,00/)
    expect(router.state.location.pathname).toBe(`/preventa/pedido/${sent[0]?.id}`)
    expect(screen.getByLabelText('Total del pedido')).toHaveTextContent('38.000,00')

    await confirmar(user)

    await waitFor(() => expect(router.state.location.pathname).toBe(`/preventa/pedidos/${sent[0]?.id}`))
    expect(sent).toHaveLength(2)
    expect(sent[1]?.id).toBe(sent[0]?.id)
    expect(sent[1]?.lines[0]?.expectedUnitPrice).toBe(19_000)
  })

  it('sin señal: el pedido queda guardado en el celular para enviarse solo', async () => {
    await setup(() => HttpResponse.error())
    const user = userEvent.setup()
    const { router } = renderApp('/preventa/pedido')

    await armarPedido(user)
    await confirmar(user)

    await waitFor(() => expect(router.state.location.pathname).toBe('/preventa/pedidos'))
    const pending = await screen.findByRole('region', { name: 'Pedidos sin enviar' })
    expect(within(pending).getByText('Kiosco El Pibe')).toBeInTheDocument()
    expect(within(pending).getByText('Sin enviar')).toBeInTheDocument()
    expect((await orderQueue.all())[0]).toMatchObject({ status: 'pending', takenOffline: true, attempts: 1 })
  })

  it('el pedido a medio armar sobrevive a cerrar la app', async () => {
    await setup(ok)
    const user = userEvent.setup()
    const first = renderApp('/preventa/pedido')
    await armarPedido(user)
    await new Promise((r) => setTimeout(r, 50)) // deja guardar el borrador
    first.unmount()

    renderApp('/preventa/pedido')

    expect(await screen.findByLabelText('Bultos de Alfajor Triple Chocolate')).toHaveValue(2)
    expect(screen.getByText('Kiosco El Pibe')).toBeInTheDocument()
  })
})
