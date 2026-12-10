import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { ProductDto, StockCountDto, StockCountLineDto, UserDto } from '@/api/types'
import { tokenStore } from '@/auth/token-store'
import { renderApp } from '@/test/render-app'
import { authResponse, http, HttpResponse, problem, server, testUser } from '@/test/server'
import { formatDifference, fromBaseUnits, toBaseUnits } from './stock-format'

const deposito: UserDto = { ...testUser, id: 'dep-id', username: 'deposito', fullName: 'Ana Gómez', role: 'Warehouse' }
const admin: UserDto = { ...testUser, id: 'adm-id', username: 'admin', fullName: 'Lisandro', role: 'Admin' }

const product = (over: Partial<ProductDto>): ProductDto => ({
  id: 'p1', code: 'P00001', name: 'Bon o Bon Leche', brand: 'Arcor', categoryId: null, categoryName: null,
  preferredSupplierId: null, preferredSupplierName: null, presentationId: 'pr1', presentationName: 'Bulto',
  unitsPerBulk: 30, price: 15_000, barcode: '7790040113428', minStock: 3,
  stock: { baseUnits: 120, bulks: 4, looseUnits: 0, status: 'Ok' }, isActive: true, canChangeUnitsPerBulk: false,
  rowVersion: 1, updatedAt: null, ...over,
})
const bonobon = product({})
const oreo = product({ id: 'p2', code: 'P00002', name: 'Galletitas Oreo', barcode: '4006381333931', presentationId: 'pr2', unitsPerBulk: 24, price: 24_000 })

describe('formato de cantidades', () => {
  it('bultos + sueltas <=> unidades base, y diferencias con signo', () => {
    expect(toBaseUnits({ bulks: '3', loose: '5' }, 30)).toBe(95)
    expect(toBaseUnits({ bulks: '', loose: '' }, 30)).toBeNull()
    expect(toBaseUnits({ bulks: '1.5', loose: '' }, 30)).toBeNull()
    expect(fromBaseUnits(95, 30)).toEqual({ bulks: '3', loose: '5' })
    expect(formatDifference(-35, 30)).toBe('−1 bulto + 5 u.')
    expect(formatDifference(60, 30)).toBe('+2 bultos')
    expect(formatDifference(0, 30)).toBe('Sin diferencia')
    expect(formatDifference(-5, 30)).toBe('−5 u.')
  })
})

describe('Corte de stock', () => {
  async function setup() {
    await tokenStore.setRefreshToken('refresh-0')
    const sent: { counts: unknown[]; closed: boolean } = { counts: [], closed: false }
    let count: StockCountDto = {
      id: 'sc1', status: 'Open', notes: 'Golosinas', startedAt: '2026-12-10T12:00:00Z', startedByName: 'Ana Gómez', closedAt: null,
      closedByName: null, lineCount: 0, linesWithDifference: 0, missingValue: 0, surplusValue: 0, lines: [],
    }
    server.use(
      http.post('/api/auth/refresh', () => HttpResponse.json(authResponse('1', deposito))),
      http.get('/api/categories', () => HttpResponse.json([])),
      http.get('/api/products', () => HttpResponse.json({ items: [bonobon, oreo], total: 2, page: 1, pageSize: 30 })),
      http.get('/api/stock-counts/sc1', () => HttpResponse.json(count)),
      http.put('/api/stock-counts/sc1/lines/:productId', async ({ request, params }) => {
        const body = (await request.json()) as { countedBaseUnits: number }
        sent.counts.push({ productId: params.productId, ...body })
        const p = [bonobon, oreo].find((x) => x.id === params.productId)!
        const diff = body.countedBaseUnits - p.stock.baseUnits
        const line: StockCountLineDto = {
          productId: p.id, productCode: p.code, productName: p.name, unitsPerBulk: p.unitsPerBulk, price: p.price,
          countedBaseUnits: body.countedBaseUnits, theoreticalBaseUnits: p.stock.baseUnits, differenceBaseUnits: diff,
          differenceValue: (diff * p.price) / p.unitsPerBulk, countedByName: 'Ana Gómez', countedAt: new Date().toISOString(),
        }
        count = { ...count, lines: [line], lineCount: 1, linesWithDifference: diff ? 1 : 0, missingValue: Math.min(line.differenceValue, 0) }
        return HttpResponse.json(line)
      }),
      http.post('/api/stock-counts/sc1/close', () => {
        sent.closed = true
        count = { ...count, status: 'Closed', closedAt: new Date().toISOString(), closedByName: 'Ana Gómez' }
        return HttpResponse.json(count)
      }),
    )
    return sent
  }

  it('se cuenta en bultos + sueltas, se ve la diferencia contra el sistema y al cerrar se ajusta', async () => {
    const sent = await setup()
    const user = userEvent.setup()
    renderApp('/admin/stock/cortes/sc1')

    const row = await screen.findByRole('listitem', { name: 'Bon o Bon Leche' })
    await user.type(within(row).getByLabelText('Bultos de Bon o Bon Leche'), '2')
    await user.type(within(row).getByLabelText('Unidades sueltas de Bon o Bon Leche'), '25{Enter}')

    expect(await within(row).findByText(/−1 bulto \+ 5 u\./)).toBeInTheDocument()
    expect(within(row).getByText(/sistema 4 bultos/)).toBeInTheDocument()
    expect(sent.counts).toEqual([{ productId: 'p1', countedBaseUnits: 85 }])
    expect(screen.getByRole('tab', { name: 'Contados (1)' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Cerrar corte' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Se contaron 1 productos y 1 tienen diferencia')
    await user.click(within(dialog).getByRole('button', { name: 'Cerrar y ajustar' }))

    await waitFor(() => expect(sent.closed).toBe(true))
    expect(await screen.findByText('Cerrado')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Cerrar corte' })).not.toBeInTheDocument()
    expect(screen.getByRole('cell', { name: '−1 bulto + 5 u.' })).toBeInTheDocument()
  })
})

describe('Ajuste manual de stock', () => {
  async function setup(respond: () => Response) {
    await tokenStore.setRefreshToken('refresh-0')
    const sent: unknown[] = []
    server.use(
      http.post('/api/auth/refresh', () => HttpResponse.json(authResponse('1', admin))),
      http.get('/api/stock/summary', () => HttpResponse.json({ ok: 2, low: 0, out: 0 })),
      http.get('/api/products', () => HttpResponse.json({ items: [bonobon, oreo], total: 2, page: 1, pageSize: 25 })),
      http.post('/api/stock/adjustments', async ({ request }) => {
        sent.push(await request.json())
        return respond()
      }),
    )
    return sent
  }

  async function quitarUnBulto(user: ReturnType<typeof userEvent.setup>) {
    await user.click(await screen.findByRole('button', { name: 'Ajustar stock de Bon o Bon Leche' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Bultos de Bon o Bon Leche'), '1')
    expect(within(dialog).getByText('Queda en 3 bultos (−1 bulto).')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('combobox', { name: 'Motivo' }))
    await user.click(await screen.findByRole('option', { name: 'Rotura' }))
    await user.type(within(dialog).getByLabelText('Detalle'), 'Se cayó en la descarga')
    await user.click(within(dialog).getByRole('button', { name: 'Ajustar stock' }))
    return dialog
  }

  it('el Admin quita un bulto con motivo y manda el stock que vio', async () => {
    const sent = await setup(() => HttpResponse.json({ ...bonobon, stock: { ...bonobon.stock, baseUnits: 90, bulks: 3 } }))
    const user = userEvent.setup()
    renderApp('/admin/stock')

    await quitarUnBulto(user)

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(sent).toEqual([{ productId: 'p1', newBaseUnits: 90, expectedCurrentBaseUnits: 120, reason: 'breakage', detail: 'Se cayó en la descarga' }])
  })

  it('si se vendió algo con el diálogo abierto, avisa y no pisa nada', async () => {
    await setup(() => problem(409, 'stock_changed', "El stock de 'Bon o Bon Leche' cambió mientras ajustabas (ahora hay 90 unidades)."))
    const user = userEvent.setup()
    renderApp('/admin/stock')

    const dialog = await quitarUnBulto(user)

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/cambió mientras ajustabas.*Cerrá y volvé a abrir/)
  })
})
