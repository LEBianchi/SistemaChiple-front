import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { OrderDto, UserDto } from '@/api/types'
import { tokenStore } from '@/auth/token-store'
import { renderApp } from '@/test/render-app'
import { authResponse, http, HttpResponse, server, testUser } from '@/test/server'

const order: OrderDto = {
  id: 'o1', status: 'Confirmed', source: 'OfflineSync', customerId: 'c1', customerCode: 'C00001', customerName: 'Kiosco El Pibe',
  salespersonId: 'u1', salespersonName: 'Juan Pérez', paymentCondition: 'CurrentAccount', orderedAt: '2026-12-10T12:00:00Z',
  confirmedAt: '2026-12-10T13:00:00Z', cancelledAt: null, cancelledByName: null, cancellationReason: null, notes: 'Entregar a la tarde',
  totalQuantity: 3, total: 55_500,
  deliveryNote: {
    id: 'd1', number: 'R 0001-00000007', pointOfSale: 1, sequenceNumber: 7, issuedAt: '2026-12-10T13:00:00Z', customerCode: 'C00001',
    customerName: 'Kiosco El Pibe', customerTaxId: null, customerAddress: null, salespersonName: 'Juan Pérez', paymentCondition: 'CurrentAccount',
    total: 55_500, isVoided: false, voidedAt: null, voidReason: null,
  },
  lines: [{ id: 'l1', productId: 'p1', presentationId: 'pr1', productCode: 'P00001', productName: 'Alfajor Triple Chocolate', presentationName: 'Bulto', unitsPerPresentation: 24, quantity: 3, unitPrice: 18_500, subtotal: 55_500 }],
}

async function setup(role: UserDto['role']) {
  await tokenStore.setRefreshToken('refresh-0')
  const sent: unknown[] = []
  let current = order
  server.use(
    http.post('/api/auth/refresh', () => HttpResponse.json(authResponse('1', { ...testUser, role, fullName: 'Ana Admin' }))),
    http.get('/api/orders/o1', () => HttpResponse.json(current)),
    http.post('/api/orders/o1/cancel', async ({ request }) => {
      sent.push(await request.json())
      current = {
        ...order, status: 'Cancelled', cancelledAt: '2026-12-10T15:00:00Z', cancelledByName: 'Ana Admin', cancellationReason: 'No lo recibió',
        deliveryNote: { ...order.deliveryNote!, isVoided: true, voidedAt: '2026-12-10T15:00:00Z', voidReason: 'No lo recibió' },
      }
      return HttpResponse.json(current)
    }),
  )
  return sent
}

describe('Pedido en el back-office', () => {
  it('muestra el remito y el Admin lo anula con motivo obligatorio', async () => {
    const sent = await setup('Admin')
    const user = userEvent.setup()
    renderApp('/admin/pedidos/o1')

    const remito = await screen.findByRole('article', { name: 'Remito R 0001-00000007' })
    expect(within(remito).getByText('Alfajor Triple Chocolate')).toBeInTheDocument()
    expect(within(remito).getByText('Cuenta corriente')).toBeInTheDocument()
    expect(screen.getByText('Celular, tomado sin señal')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Anular' }))
    const dialog = await screen.findByRole('alertdialog')
    await user.click(within(dialog).getByRole('button', { name: 'Anular remito' }))
    expect(await within(dialog).findByText('Indicá el motivo de la anulación.')).toBeInTheDocument()
    expect(sent).toHaveLength(0)

    await user.type(within(dialog).getByLabelText('Motivo'), 'No lo recibió')
    await user.click(within(dialog).getByRole('button', { name: 'Anular remito' }))

    expect(await screen.findByText(/por Ana Admin\. Motivo: No lo recibió/)).toBeInTheDocument()
    expect(screen.getByText('Anulado', { selector: '[data-slot="badge"]' })).toBeInTheDocument()
    expect(sent).toEqual([{ reason: 'No lo recibió' }])
    expect(screen.queryByRole('button', { name: 'Anular' })).not.toBeInTheDocument()
  })

  it('Depósito ve el remito pero no puede anular', async () => {
    await setup('Warehouse')
    renderApp('/admin/pedidos/o1')

    expect(await screen.findByRole('article', { name: 'Remito R 0001-00000007' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Anular' })).not.toBeInTheDocument()
  })
})
