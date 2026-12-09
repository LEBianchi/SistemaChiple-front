import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { GoodsReceiptDto, ProductDto, SaveGoodsReceiptRequest, UserDto } from '@/api/types'
import { tokenStore } from '@/auth/token-store'
import { renderApp } from '@/test/render-app'
import { authResponse, http, HttpResponse, problem, server, testUser } from '@/test/server'

const deposito: UserDto = { ...testUser, id: 'dep-id', username: 'deposito', fullName: 'Ana Gómez', role: 'Warehouse' }

const product = (over: Partial<ProductDto>): ProductDto => ({
  id: 'p1', code: 'P00001', name: 'Bon o Bon Leche', brand: 'Arcor', categoryId: null, categoryName: null,
  preferredSupplierId: null, preferredSupplierName: null, presentationId: 'pr1', presentationName: 'Bulto',
  unitsPerBulk: 30, price: 15600, barcode: '7790040113428', minStock: 3,
  stock: { baseUnits: 60, bulks: 2, looseUnits: 0, status: 'Low' }, isActive: true, canChangeUnitsPerBulk: false,
  rowVersion: 1, updatedAt: null, ...over,
})
const bonobon = product({})
const oreo = product({ id: 'p2', code: 'P00002', name: 'Galletitas Oreo', barcode: '4006381333931', presentationId: 'pr2', unitsPerBulk: 24 })

/** Sesión de Depósito + catálogo simulado. Devuelve lo que llegó al servidor. */
async function setup() {
  await tokenStore.setRefreshToken('refresh-0')
  const sent: { save?: SaveGoodsReceiptRequest; confirm?: unknown } = {}
  server.use(
    http.post('/api/auth/refresh', () => HttpResponse.json(authResponse('1', deposito))),
    http.get('/api/suppliers', () => HttpResponse.json([{ id: 's1', name: 'Arcor SAIC', taxId: null, phone: null, isActive: true }])),
    http.get('/api/products', ({ request }) => {
      const search = new URL(request.url).searchParams.get('search') ?? ''
      const items = [bonobon, oreo].filter((p) => p.barcode === search || p.name.toLowerCase().includes(search.toLowerCase()))
      return HttpResponse.json({ items, total: items.length, page: 1, pageSize: 8 })
    }),
    http.post('/api/goods-receipts', async ({ request }) => {
      sent.save = (await request.json()) as SaveGoodsReceiptRequest
      const receipt: GoodsReceiptDto = {
        id: 'gr1', status: 'Draft', source: 'Manual', supplierId: sent.save.supplierId, supplierName: 'Arcor SAIC',
        supplierInvoiceNumber: sent.save.supplierInvoiceNumber, invoiceDate: sent.save.invoiceDate, notes: null, totalCost: 0,
        createdAt: new Date().toISOString(), createdByName: 'Ana Gómez', confirmedAt: null, confirmedByName: null, rowVersion: 7, lines: [],
      }
      return HttpResponse.json(receipt, { status: 201 })
    }),
    http.post('/api/goods-receipts/gr1/confirm', async ({ request }) => {
      sent.confirm = await request.json()
      return HttpResponse.json({ id: 'gr1', status: 'Confirmed', lines: [], rowVersion: 8 })
    }),
    http.get('/api/goods-receipts', () => HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 25 })),
  )
  return sent
}

describe('Ingreso manual de mercadería', () => {
  it('escáner: EAN + Enter agrega el producto y escanearlo de nuevo suma un bulto', async () => {
    await setup()
    const user = userEvent.setup()
    renderApp('/admin/ingresos/nuevo')

    const picker = await screen.findByRole('combobox', { name: 'Agregar producto' })
    // Como un escáner: tipea el código y Enter de inmediato, sin esperar resultados.
    await user.type(picker, '7790040113428{Enter}')
    expect(await screen.findByLabelText('Bultos de Bon o Bon Leche')).toHaveValue('1')
    expect(screen.getByText(/= 30 u\./)).toBeInTheDocument()

    await user.type(picker, '7790040113428{Enter}')
    await waitFor(() => expect(screen.getByLabelText('Bultos de Bon o Bon Leche')).toHaveValue('2'))
    expect(screen.getAllByLabelText(/^Bultos de/)).toHaveLength(1)
  })

  it('confirma: guarda el borrador, confirma con su rowVersion y vuelve al listado', async () => {
    const sent = await setup()
    const user = userEvent.setup()
    const { router } = renderApp('/admin/ingresos/nuevo')

    const picker = await screen.findByRole('combobox', { name: 'Agregar producto' })
    await user.type(picker, 'oreo')
    await user.click(await screen.findByRole('option', { name: /Galletitas Oreo/ }))
    const qty = screen.getByLabelText('Bultos de Galletitas Oreo')
    await user.clear(qty)
    await user.type(qty, '10')
    await user.type(screen.getByLabelText('Costo por bulto de Galletitas Oreo'), '20.000,50')
    await user.type(screen.getByLabelText('N° de factura / remito'), 'A-0001-1')

    await user.click(screen.getByRole('button', { name: 'Confirmar ingreso' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(within(dialog).getByText(/10 bultos/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/ingresos'))
    expect(sent.save?.lines).toEqual([{ productId: 'p2', presentationId: 'pr2', quantity: 10, unitCost: 20000.5 }])
    expect(sent.save?.supplierInvoiceNumber).toBe('A-0001-1')
    expect(sent.confirm).toEqual({ rowVersion: 7 })
  })

  it('cantidad inválida: no llama a la API y marca el renglón', async () => {
    const sent = await setup()
    const user = userEvent.setup()
    renderApp('/admin/ingresos/nuevo')

    await user.type(await screen.findByRole('combobox', { name: 'Agregar producto' }), '7790040113428{Enter}')
    const qty = await screen.findByLabelText('Bultos de Bon o Bon Leche')
    await user.clear(qty)
    await user.type(qty, '1,5')
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }))

    expect(await screen.findByText('Cantidad entera de 1 a 100.000.')).toBeInTheDocument()
    expect(sent.save).toBeUndefined()
  })

  it('factura repetida: muestra el aviso del servidor en el campo', async () => {
    await setup()
    server.use(http.post('/api/goods-receipts', () => problem(409, 'duplicate_supplier_invoice', 'La factura A-1 de ese proveedor ya está cargada en otro ingreso.')))
    const user = userEvent.setup()
    renderApp('/admin/ingresos/nuevo')

    await user.type(await screen.findByLabelText('N° de factura / remito'), 'A-1')
    await user.click(screen.getByRole('button', { name: 'Guardar borrador' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('ya está cargada en otro ingreso')
  })
})
