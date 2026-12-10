import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { GoodsReceiptDto, GoodsReceiptLineDto, ProductDto, SaveGoodsReceiptRequest, UserDto } from '@/api/types'
import { tokenStore } from '@/auth/token-store'
import { renderApp } from '@/test/render-app'
import { authResponse, http, HttpResponse, problem, server, testUser } from '@/test/server'
import { scanStore } from './scan-store'

const deposito: UserDto = { ...testUser, id: 'dep-id', username: 'deposito', fullName: 'Ana Gómez', role: 'Warehouse' }

const product = (over: Partial<ProductDto>): ProductDto => ({
  id: 'p1', code: 'P00001', name: 'Chupetín Pico Dulce', brand: 'Arcor', categoryId: null, categoryName: null,
  preferredSupplierId: null, preferredSupplierName: null, presentationId: 'pr1', presentationName: 'Bulto',
  unitsPerBulk: 50, price: 9000, barcode: '7790040000018', minStock: 0,
  stock: { baseUnits: 0, bulks: 0, looseUnits: 0, status: 'Out' }, isActive: true, canChangeUnitsPerBulk: true,
  rowVersion: 1, updatedAt: null, ...over,
})
const pico = product({})
const bonobon = product({ id: 'p2', code: 'P00002', name: 'Bon o Bon Leche', presentationId: 'pr2', unitsPerBulk: 30, barcode: null })

const line = (over: Partial<GoodsReceiptLineDto>): GoodsReceiptLineDto => ({
  id: 'l1', productId: null, productCode: null, productName: null, rawDescription: 'X', presentationId: null, presentationName: null,
  unitsPerPresentation: null, quantity: 1, unitCost: 0, subtotal: 0, supplierProductCode: null, ...over,
})

const scanned: GoodsReceiptDto = {
  id: 'gr9', status: 'Draft', source: 'InvoiceScan', supplierId: null, supplierName: null, supplierInvoiceNumber: '0005-00001201',
  invoiceDate: '2026-12-09', notes: null, totalCost: 73_440, createdAt: '2026-12-10T12:00:00Z', createdByName: 'Ana Gómez',
  confirmedAt: null, confirmedByName: null, rowVersion: 3,
  lines: [
    line({ id: 'l1', productId: 'p1', productCode: 'P00001', productName: 'Chupetín Pico Dulce', rawDescription: 'CHUPETIN PICO DULCE X 50', presentationId: 'pr1', unitsPerPresentation: 50, quantity: 5, unitCost: 7200, subtotal: 36_000, supplierProductCode: '10023' }),
    line({ id: 'l2', rawDescription: 'BON O BON LECHE 30U', quantity: 3, unitCost: 12_480, subtotal: 37_440, supplierProductCode: '10871' }),
  ],
  scan: {
    isInvoice: true, supplierName: 'ARCOR S.A.I.C.', supplierTaxId: '30-50279317-5', invoiceType: 'A', invoiceNumber: '0005-00001201',
    invoiceDate: '2026-12-09', subtotal: 73_440, total: 88_862.4, warnings: ['Renglón 2: el precio se lee con dificultad.'],
    lines: [
      { description: 'CHUPETIN PICO DULCE X 50', supplierCode: '10023', barcode: '7790040000018', quantity: 5, unitsPerPackage: 50, unitPrice: 7200, discountPercent: null, lineTotal: 36_000 },
      { description: 'BON O BON LECHE 30U', supplierCode: '10871', barcode: null, quantity: 3, unitsPerPackage: 30, unitPrice: 12_480, discountPercent: null, lineTotal: 37_440 },
    ],
  },
}

async function login() {
  await tokenStore.setRefreshToken('refresh-0')
  server.use(
    http.post('/api/auth/refresh', () => HttpResponse.json(authResponse('1', deposito))),
    http.get('/api/suppliers', () => HttpResponse.json([{ id: 's1', name: 'Arcor SAIC', taxId: '30502793175', phone: null, isActive: true }])),
    http.get('/api/goods-receipts', () => HttpResponse.json({ items: [], total: 0, page: 1, pageSize: 25 })),
    http.get('/api/categories', () => HttpResponse.json([])),
    http.get('/api/products/brands', () => HttpResponse.json([])),
    http.get('/api/products', ({ request }) => {
      const search = (new URL(request.url).searchParams.get('search') ?? '').toLowerCase()
      const items = [pico, bonobon].filter((p) => p.name.toLowerCase().includes(search))
      return HttpResponse.json({ items, total: items.length, page: 1, pageSize: 8 })
    }),
  )
}

beforeEach(() => {
  // jsdom no implementa las URLs de blobs (vista previa de las fotos).
  URL.createObjectURL = vi.fn(() => `blob:${crypto.randomUUID()}`)
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => scanStore.remove('gr9'))

const jpg = (name: string) => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], name, { type: 'image/jpeg' })

describe('Ingreso desde foto de factura', () => {
  it('sube las hojas, la IA arma el borrador y la foto queda solo en el dispositivo', async () => {
    await login()
    let received: FormData | undefined
    server.use(
      http.post('/api/goods-receipts/scan', async ({ request }) => {
        received = await request.formData()
        return HttpResponse.json(scanned, { status: 201 })
      }),
      http.get('/api/goods-receipts/gr9', () => HttpResponse.json(scanned)),
    )
    const user = userEvent.setup()
    const { router } = renderApp('/admin/ingresos/factura')

    await user.upload(await screen.findByTestId('files-input'), [jpg('hoja1.jpg'), jpg('hoja2.jpg')])
    expect(await screen.findByAltText('Hoja 2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Quitar hoja 2' }))
    expect(screen.queryByAltText('Hoja 2')).not.toBeInTheDocument()
    await user.upload(screen.getByTestId('camera-input'), jpg('foto.jpg'))

    await user.click(screen.getByRole('button', { name: 'Leer factura' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/ingresos/gr9'))
    // (en jsdom el nombre del archivo no sobrevive al FormData de MSW: se cuentan)
    expect(received?.getAll('files')).toHaveLength(2)
    expect(received?.get('supplierId')).toBeNull() // "Detectar por CUIT"
    expect(await screen.findByText(/Se leyeron 2 renglones: 1 asociados solos/)).toBeInTheDocument()
    expect((await scanStore.load('gr9')).map((f) => f.name)).toEqual(['hoja1.jpg', 'foto.jpg'])
    expect(await screen.findByRole('button', { name: /Ver la factura \(2 hojas\)/ })).toBeInTheDocument()
  })

  it('si la IA falla muestra el motivo (aunque sea un 503)', async () => {
    await login()
    server.use(http.post('/api/goods-receipts/scan', () => problem(503, 'invoice_scan_not_configured', 'La lectura de facturas no está configurada (falta Gemini:ApiKey en el servidor).')))
    const user = userEvent.setup()
    renderApp('/admin/ingresos/factura')

    await user.upload(await screen.findByTestId('files-input'), jpg('f.jpg'))
    await user.click(screen.getByRole('button', { name: 'Leer factura' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('falta Gemini:ApiKey')
  })

  it('no deja confirmar con renglones sin asociar; al asociarlos manda cómo los llama la factura', async () => {
    await login()
    const sent: { save?: SaveGoodsReceiptRequest; confirm?: unknown } = {}
    server.use(
      http.get('/api/goods-receipts/gr9', () => HttpResponse.json(scanned)),
      http.put('/api/goods-receipts/gr9', async ({ request }) => {
        sent.save = (await request.json()) as SaveGoodsReceiptRequest
        return HttpResponse.json({ ...scanned, supplierId: sent.save.supplierId, rowVersion: 4 })
      }),
      http.post('/api/goods-receipts/gr9/confirm', async ({ request }) => {
        sent.confirm = await request.json()
        return HttpResponse.json({ ...scanned, status: 'Confirmed', rowVersion: 5 })
      }),
    )
    const user = userEvent.setup()
    const { router } = renderApp('/admin/ingresos/gr9')

    // Lo que leyó la IA: proveedor sin dar de alta y el aviso.
    expect(await screen.findByText('ARCOR S.A.I.C.')).toBeInTheDocument()
    expect(screen.getByText(/No hay ningún proveedor con ese CUIT/)).toBeInTheDocument()
    expect(screen.getByText('Renglón 2: el precio se lee con dificultad.')).toBeInTheDocument()
    expect(screen.getByText(/1 sin asociar/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Confirmar ingreso' }))
    expect(await screen.findByText('Asocialo a un producto (o quitalo) para poder confirmar.')).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Asociar producto de BON O BON LECHE 30U' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByRole('combobox', { name: 'Agregar producto' }), 'bon o bon')
    await user.click(await within(dialog).findByRole('option', { name: /Bon o Bon Leche/ }))

    expect(await screen.findByLabelText('Bultos de Bon o Bon Leche')).toHaveValue('3')
    await user.click(screen.getByRole('combobox', { name: 'Proveedor' }))
    await user.click(await screen.findByRole('option', { name: 'Arcor SAIC' }))

    await user.click(screen.getByRole('button', { name: 'Confirmar ingreso' }))
    await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Confirmar' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/ingresos'))
    expect(sent.save?.supplierId).toBe('s1')
    expect(sent.save?.lines).toEqual([
      { productId: 'p1', presentationId: 'pr1', quantity: 5, unitCost: 7200, rawDescription: 'CHUPETIN PICO DULCE X 50', supplierProductCode: '10023' },
      { productId: 'p2', presentationId: 'pr2', quantity: 3, unitCost: 12_480, rawDescription: 'BON O BON LECHE 30U', supplierProductCode: '10871' },
    ])
    expect(sent.confirm).toEqual({ rowVersion: 4 })
  })

  it('producto nuevo: el alta viene precargada con lo leído y queda asociado', async () => {
    await login()
    let created: Record<string, unknown> | undefined
    const turron = { description: 'TURRON ARCOR 25G X 50', supplierCode: '30544', barcode: '7790040012349', quantity: 4, unitsPerPackage: 50, unitPrice: 15_900, discountPercent: null, lineTotal: 63_600 }
    const withNew: GoodsReceiptDto = {
      ...scanned,
      lines: [line({ id: 'l3', rawDescription: turron.description, supplierProductCode: '30544', quantity: 4, unitCost: 15_900 })],
      scan: { ...scanned.scan!, lines: [turron] },
    }
    server.use(
      http.get('/api/goods-receipts/gr9', () => HttpResponse.json(withNew)),
      http.post('/api/products', async ({ request }) => {
        created = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(product({ id: 'p9', code: 'P00099', name: String(created.name), presentationId: 'pr9', unitsPerBulk: 50 }), { status: 201 })
      }),
    )
    const user = userEvent.setup()
    renderApp('/admin/ingresos/gr9')

    await user.click(await screen.findByRole('button', { name: 'Crear producto para TURRON ARCOR 25G X 50' }))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByLabelText('Nombre')).toHaveValue('Turron Arcor 25g X 50')
    expect(within(dialog).getByLabelText('Código de barras (EAN)')).toHaveValue('7790040012349')
    expect(within(dialog).getByLabelText('Unidades por bulto')).toHaveValue('50')
    await user.type(within(dialog).getByLabelText('Precio final por bulto (con IVA)'), '21000')
    await user.click(within(dialog).getByRole('button', { name: 'Crear producto' }))

    expect(await screen.findByLabelText('Bultos de Turron Arcor 25g X 50')).toHaveValue('4')
    expect(created).toMatchObject({ name: 'Turron Arcor 25g X 50', barcode: '7790040012349', unitsPerBulk: 50, price: 21000 })
    expect(screen.queryByText(/sin asociar/)).not.toBeInTheDocument()
  })
})
