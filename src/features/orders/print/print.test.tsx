import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { OrderDto } from '@/api/types'
import { tokenStore } from '@/auth/token-store'
import { renderApp } from '@/test/render-app'
import { authResponse, http, HttpResponse, server } from '@/test/server'
import { buildDeliveryNoteDoc, deliveryNoteFileName } from './pdf'
import { shareText } from './share'

const order: OrderDto = {
  id: 'o1', status: 'Confirmed', source: 'Online', customerId: 'c1', customerCode: 'C00001', customerName: 'Kiosco El Pibe',
  salespersonId: 'u1', salespersonName: 'Juan Pérez', paymentCondition: 'CurrentAccount', orderedAt: '2026-12-10T12:00:00Z',
  confirmedAt: '2026-12-10T13:00:00Z', cancelledAt: null, cancelledByName: null, cancellationReason: null, notes: 'Dejar en la puerta',
  totalQuantity: 3, total: 55_500,
  deliveryNote: {
    id: 'd1', number: 'R 0001-00000042', pointOfSale: 1, sequenceNumber: 42, issuedAt: '2026-12-10T13:00:00Z', customerCode: 'C00001',
    customerName: 'Kiosco El Pibe', customerTaxId: '20-12345678-9', customerAddress: null, salespersonName: 'Juan Pérez',
    paymentCondition: 'CurrentAccount', total: 55_500, isVoided: false, voidedAt: null, voidReason: null,
  },
  lines: [{ id: 'l1', productId: 'p1', presentationId: 'pr1', productCode: 'P00001', productName: 'Alfajor Triple Chocolate', presentationName: 'Bulto', unitsPerPresentation: 24, quantity: 3, unitPrice: 18_500, subtotal: 55_500 }],
}
const business = { name: 'Distribuidora Test', legalName: null, taxId: '30-71234567-8', taxCondition: 'Responsable Inscripto', address: 'Calle 123', phone: null, email: null, logoUrl: null, footer: 'Gracias por su compra.' }

describe('PDF del remito', () => {
  it('lleva encabezado, número, cliente, renglones, total y firma', async () => {
    const doc = await buildDeliveryNoteDoc(order, business)
    const raw = doc.output()

    expect(raw.startsWith('%PDF-')).toBe(true)
    for (const text of ['Distribuidora Test', 'REMITO', 'R 0001-00000042', 'Kiosco El Pibe', 'Alfajor Triple Chocolate', 'Cuenta corriente', 'Recib'])
      expect(raw).toContain(text)
    expect(deliveryNoteFileName(order)).toBe('Remito-0001-00000042.pdf')
    expect(shareText(order, business)).toMatch(/Distribuidora Test · Remito R 0001-00000042 · Kiosco El Pibe · Total \$\s?55\.500,00/)
  })

  it('si el logo no carga o no es una imagen, el PDF sale igual (sin logo)', async () => {
    server.use(http.get('*/logo.png', () => new HttpResponse('<html></html>', { headers: { 'Content-Type': 'text/html' } })))
    const raw = (await buildDeliveryNoteDoc(order, { ...business, logoUrl: 'http://localhost/logo.png' })).output()
    expect(raw).toContain('R 0001-00000042')
  })

  it('un remito anulado sale marcado', async () => {
    const voided = { ...order, status: 'Cancelled' as const, deliveryNote: { ...order.deliveryNote!, isVoided: true, voidReason: 'Error de carga' } }
    const raw = (await buildDeliveryNoteDoc(voided, business)).output()
    expect(raw).toContain('ANULADO')
    expect(raw).toContain('Error de carga')
  })
})

describe('Imprimir y compartir desde el celular', () => {
  const print = vi.fn()
  const share = vi.fn()

  beforeEach(async () => {
    localStorage.clear()
    window.print = print
    Object.assign(navigator, { canShare: () => true, share })
    await tokenStore.setRefreshToken('refresh-0')
    server.use(
      http.post('/api/auth/refresh', () => HttpResponse.json(authResponse('1'))),
      http.get('/api/sales/orders/o1', () => HttpResponse.json(order)),
    )
  })
  afterEach(() => {
    print.mockReset()
    share.mockReset()
  })

  it('imprime el remito en A4 con el diálogo del sistema (impresoras WiFi)', async () => {
    const user = userEvent.setup()
    renderApp('/preventa/pedidos/o1')

    await user.click(await screen.findByRole('button', { name: 'Imprimir' }))

    await waitFor(() => expect(print).toHaveBeenCalledOnce())
    const printable = document.getElementById('chiple-print')!
    expect(printable.dataset.format).toBe('a4')
    expect(within(printable).getByText('R 0001-00000042')).toBeInTheDocument()
    expect(within(printable).getByText('Distribuidora Test')).toBeInTheDocument()
    expect(document.getElementById('chiple-print-page')?.textContent).toContain('size: A4')
  })

  it('el formato ticket 80 mm queda recordado en el celular', async () => {
    const user = userEvent.setup()
    const first = renderApp('/preventa/pedidos/o1')
    await user.click(await screen.findByRole('radio', { name: 'Ticket 80 mm' }))
    first.unmount()

    renderApp('/preventa/pedidos/o1')
    expect(await screen.findByRole('radio', { name: 'Ticket 80 mm' })).toHaveAttribute('aria-checked', 'true')
    await user.click(screen.getByRole('button', { name: 'Imprimir' }))

    await waitFor(() => expect(print).toHaveBeenCalledOnce())
    expect(document.getElementById('chiple-print')!.dataset.format).toBe('ticket')
    expect(document.getElementById('chiple-print-page')?.textContent).toMatch(/size: 80mm \d+mm/)
  })

  it('WhatsApp: comparte el PDF con el menú del sistema', async () => {
    share.mockResolvedValue(undefined)
    const user = userEvent.setup()
    renderApp('/preventa/pedidos/o1')

    await user.click(await screen.findByRole('button', { name: 'WhatsApp' }))

    await waitFor(() => expect(share).toHaveBeenCalledOnce())
    const data = share.mock.calls[0]![0] as ShareData
    const file = data.files![0]!
    expect(file.name).toBe('Remito-0001-00000042.pdf')
    expect(file.type).toBe('application/pdf')
    expect(data.text).toContain('Kiosco El Pibe')
  })

  it('sin señal: reimprime el remito guardado en el celular', async () => {
    const user = userEvent.setup()
    const first = renderApp('/preventa/pedidos/o1')
    expect(await screen.findByRole('article', { name: 'Remito R 0001-00000042' })).toBeInTheDocument()
    first.unmount()

    server.use(http.get('/api/sales/orders/o1', () => HttpResponse.error()))
    renderApp('/preventa/pedidos/o1')

    expect(await screen.findByText(/Sin señal: remito guardado/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Imprimir' }))
    await waitFor(() => expect(print).toHaveBeenCalledOnce())
  })
})
