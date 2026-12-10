import { describe, expect, it } from 'vitest'
import type { OrderConflictIssue, SalesCatalogItemDto } from '@/api/types'
import { uuidv7 } from '@/lib/uuid'
import { addToCart, applyConflictIssues, cartBulks, cartTotal, setQuantity, toPlaceOrderRequest, type CartLine } from './cart'
import { filterCatalog, normalizeText } from './offline-cache'

const item = (over: Partial<SalesCatalogItemDto>): SalesCatalogItemDto => ({
  id: 'p1', code: 'P00001', name: 'Alfajor Triple Chocolate', brand: 'Guaymallén', categoryId: 'c1', categoryName: 'Alfajores',
  presentationId: 'pr1', presentationName: 'Bulto', unitsPerBulk: 24, price: 18_500, barcode: '7790040000016',
  stock: { baseUnits: 240, bulks: 10, looseUnits: 0, status: 'Ok' }, ...over,
})
const alfajor = item({})
const chicle = item({ id: 'p2', code: 'P00002', name: 'Chicle Beldent Menta', brand: 'Beldent', categoryId: 'c2', presentationId: 'pr2', price: 11_900.5, barcode: '7790040000023' })
const oreo = item({ id: 'p3', code: 'P00003', name: 'Galletitas Oreo', brand: 'Oreo', categoryId: 'c3', presentationId: 'pr3', price: 27_400, barcode: null })

const issue = (over: Partial<OrderConflictIssue>): OrderConflictIssue => ({
  lineIndex: 0, productId: 'p1', presentationId: 'pr1', productName: 'x', reason: 'price_changed',
  expectedUnitPrice: null, currentUnitPrice: null, requestedQuantity: 1, availableQuantity: null, ...over,
})

describe('carrito', () => {
  it('agregar el mismo producto suma en el mismo renglón y los totales redondean a centavos', () => {
    let lines: CartLine[] = []
    lines = addToCart(lines, alfajor)
    lines = addToCart(lines, chicle, 3)
    lines = addToCart(lines, alfajor, 2)
    expect(lines.map((l) => [l.name, l.quantity])).toEqual([['Alfajor Triple Chocolate', 3], ['Chicle Beldent Menta', 3]])
    expect(cartBulks(lines)).toBe(6)
    expect(cartTotal(lines)).toBe(55_500 + 35_701.5)
    expect(setQuantity(lines, 'pr1', 0)).toHaveLength(1)
    expect(setQuantity(lines, 'pr2', 7.9).find((l) => l.presentationId === 'pr2')?.quantity).toBe(7)
  })

  it('arma el request con el precio que vio el preventista y sin observaciones vacías', () => {
    const lines = addToCart([], chicle, 2)
    const req = toPlaceOrderRequest({
      orderId: 'id-1', customer: { id: 'c1', code: 'C00001', businessName: 'Kiosco' }, paymentCondition: 'CurrentAccount',
      notes: '   ', lines, orderedAt: '2026-12-10T12:00:00Z', takenOffline: true,
    })
    expect(req).toEqual({
      id: 'id-1', customerId: 'c1', paymentCondition: 'CurrentAccount', orderedAt: '2026-12-10T12:00:00Z', notes: null, takenOffline: true,
      lines: [{ productId: 'p2', presentationId: 'pr2', quantity: 2, expectedUnitPrice: 11_900.5 }],
    })
  })

  it('aplica los conflictos del servidor: precio nuevo, ajuste a lo disponible y quita lo que ya no se vende', () => {
    const lines = [alfajor, chicle, oreo].reduce<CartLine[]>((acc, p) => addToCart(acc, p, 5), [])
    const { lines: next, notices } = applyConflictIssues(lines, [
      issue({ lineIndex: 0, reason: 'insufficient_stock', availableQuantity: 2, currentUnitPrice: 18_500 }),
      issue({ lineIndex: 0, reason: 'price_changed', currentUnitPrice: 19_000 }),
      issue({ lineIndex: 1, reason: 'product_unavailable' }),
      issue({ lineIndex: 2, reason: 'insufficient_stock', availableQuantity: 0 }),
    ])
    expect(next).toEqual([{ ...lines[0], quantity: 2, unitPrice: 19_000 }])
    expect(notices).toHaveLength(4)
    expect(notices[0]).toMatch(/pediste 5 bultos y quedan 2 bultos/)
    expect(notices[1]).toMatch(/cambió de precio/)
    expect(notices[2]).toMatch(/ya no se vende/)
    expect(notices[3]).toMatch(/sin stock/)
  })
})

describe('búsqueda local del catálogo', () => {
  const items = [alfajor, chicle, oreo]

  it('por palabras, sin importar acentos ni mayúsculas', () => {
    expect(filterCatalog(items, 'alf choc').map((p) => p.id)).toEqual(['p1'])
    expect(filterCatalog(items, 'GUAYMALLEN').map((p) => p.id)).toEqual(['p1'])
    expect(normalizeText('Guaymallén')).toBe('guaymallen')
  })

  it('código de barras o código interno exacto (escáner)', () => {
    expect(filterCatalog(items, '7790040000023').map((p) => p.id)).toEqual(['p2'])
    expect(filterCatalog(items, '779-0040000023').map((p) => p.id)).toEqual(['p2'])
    expect(filterCatalog(items, 'p00003')[0]?.id).toBe('p3')
  })

  it('filtra por categoría y ordena por nombre', () => {
    expect(filterCatalog(items, '', 'c2').map((p) => p.id)).toEqual(['p2'])
    expect(filterCatalog(items, '').map((p) => p.name)).toEqual(['Alfajor Triple Chocolate', 'Chicle Beldent Menta', 'Galletitas Oreo'])
  })
})

describe('uuidv7', () => {
  it('formato RFC 9562 y ordenable por tiempo', () => {
    const a = uuidv7(1_700_000_000_000)
    const b = uuidv7(1_700_000_000_001)
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(a < b).toBe(true)
    expect(a.slice(0, 13)).toBe('018bcfe5-6800')
  })
})
