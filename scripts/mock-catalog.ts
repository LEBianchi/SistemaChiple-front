/**
 * Fase 3 del MOCK: catálogo, stock (con kardex), proveedores, clientes, ingresos y preventa.
 * Mismo contrato que la API real (rutas, DTOs y códigos de error). Datos de ejemplo de un mayorista de golosinas.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'

type Role = 'Admin' | 'Warehouse' | 'Salesperson'
interface AuthUser { id: string; fullName: string; role: Role; isActive: boolean }

export interface MockContext {
  send: (res: ServerResponse, status: number, body?: unknown) => void
  problem: (res: ServerResponse, status: number, code: string, detail: string, errors?: Record<string, string[]>) => void
  readJson: <T>(req: IncomingMessage) => Promise<T>
  users: () => AuthUser[]
}

const nowIso = () => new Date().toISOString()
const daysAgo = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString()
const round2 = (n: number) => Math.round(n * 100) / 100

// ---------------------------------------------------------------- datos
interface Category { id: string; name: string; isActive: boolean }
interface Supplier { id: string; name: string; taxId: string | null; phone: string | null; isActive: boolean }
interface Product {
  id: string; code: string; name: string; brand: string | null; categoryId: string | null; preferredSupplierId: string | null
  presentationId: string; unitsPerBulk: number; price: number; barcode: string | null; minStock: number; isActive: boolean
  rowVersion: number; updatedAt: string | null
}
interface Movement { id: string; productId: string; occurredAt: string; type: string; quantity: number; balanceAfter: number; reason: string | null; referenceType: string; referenceId: string | null; userId: string }
interface Customer { id: string; code: string; businessName: string; salespersonId: string | null; isActive: boolean; rowVersion: number; createdAt: string }
interface ReceiptLine { id: string; productId: string | null; presentationId: string | null; quantity: number; unitCost: number; rawDescription: string | null; supplierProductCode: string | null }
interface ScanLine { description: string; supplierCode: string | null; barcode: string | null; quantity: number; unitsPerPackage: number | null; unitPrice: number | null; discountPercent: number | null; lineTotal: number | null }
interface Scan {
  isInvoice: boolean; supplierName: string | null; supplierTaxId: string | null; invoiceType: string | null; invoiceNumber: string | null
  invoiceDate: string | null; subtotal: number | null; total: number | null; lines: ScanLine[]; warnings: string[]; model: string
}
interface Receipt {
  id: string; status: 'Draft' | 'Confirmed' | 'Discarded'; source: 'Manual' | 'InvoiceScan'; supplierId: string | null; supplierInvoiceNumber: string | null; invoiceDate: string | null
  notes: string | null; lines: ReceiptLine[]; createdAt: string; createdById: string; confirmedAt: string | null; confirmedById: string | null; rowVersion: number
  scan: Scan | null
}

const categories: Category[] = []
const suppliers: Supplier[] = []
const products: Product[] = []
const stock = new Map<string, number>() // productId => unidades
const movements: Movement[] = []
const customers: Customer[] = []
const receipts: Receipt[] = []
// Fase 7: lo aprendido de las facturas => "proveedor|c:CODIGO" o "proveedor|d:DESCRIPCION" -> producto
const supplierMappings = new Map<string, string>()
let scanSeq = 0

// Fase 4: pedidos y remitos
interface OrderLine { id: string; productId: string; presentationId: string; productCode: string; productName: string; presentationName: string; unitsPerPresentation: number; quantity: number; unitPrice: number; subtotal: number }
interface Order {
  id: string; status: 'Confirmed' | 'Cancelled'; source: 'Online' | 'OfflineSync'; customerId: string; customerCode: string; customerName: string
  salespersonId: string; salespersonName: string; paymentCondition: string; orderedAt: string; confirmedAt: string
  cancelledAt: string | null; cancelledById: string | null; cancellationReason: string | null; notes: string | null; total: number
  lines: OrderLine[]; noteId: string; noteNumber: number
}
const orders: Order[] = []

// Fase 5: cortes de stock
interface CountLine { productId: string; counted: number; theoretical: number; countedById: string; countedAt: string }
interface StockCount { id: string; status: 'Open' | 'Closed' | 'Cancelled'; notes: string | null; startedAt: string; startedById: string; closedAt: string | null; closedById: string | null; lines: CountLine[] }
const stockCounts: StockCount[] = []
const ADJUSTMENT_LABELS: Record<string, string> = { breakage: 'Rotura', expired: 'Vencimiento', theft: 'Robo / faltante', loading_error: 'Error de carga', other: 'Otro' }
let deliveryNoteSeq = 0
let productSeq = 0
let customerSeq = 0
let seeded = false

export function isValidGs1(v: string) {
  if (!/^\d+$/.test(v) || ![8, 12, 13, 14].includes(v.length)) return false
  let sum = 0
  for (let i = v.length - 2; i >= 0; i--) sum += (v.length - 2 - i) % 2 === 0 ? Number(v[i]) * 3 : Number(v[i])
  return (10 - (sum % 10)) % 10 === Number(v[v.length - 1])
}
function withCheckDigit(body: string) {
  let sum = 0
  for (let i = body.length - 1, w = 0; i >= 0; i--, w++) sum += Number(body[i]) * (w % 2 === 0 ? 3 : 1)
  return body + ((10 - (sum % 10)) % 10)
}

function seed(ctx: MockContext) {
  if (seeded) return
  seeded = true
  const cat = (name: string) => { const c = { id: randomUUID(), name, isActive: true }; categories.push(c); return c.id }
  const alfajores = cat('Alfajores'), golosinas = cat('Golosinas'), galletitas = cat('Galletitas'), chicles = cat('Chicles y caramelos'), bebidas = cat('Bebidas')
  const sup = (name: string, taxId: string | null, phone: string | null) => { const s = { id: randomUUID(), name, taxId, phone, isActive: true }; suppliers.push(s); return s.id }
  const arcor = sup('Arcor SAIC', '30502793175', '0800-888-2726'), mondelez = sup('Mondelez Argentina', null, null), georgalos = sup('Georgalos', null, '3814123456')

  const seedProducts: [string, string, string, string, number, number, number, number][] = [
    // nombre, marca, categoría, proveedor, unidades x bulto, precio bulto, bultos en stock, mínimo
    ['Alfajor Triple Chocolate', 'Guaymallén', alfajores, georgalos, 24, 18_500, 30, 5],
    ['Alfajor Simple Blanco', 'Guaymallén', alfajores, georgalos, 24, 14_200, 4, 5],
    ['Alfajor Jorgito Chocolate', 'Jorgito', alfajores, georgalos, 18, 21_300, 0, 3],
    ['Alfajor Milka Mousse', 'Milka', alfajores, mondelez, 12, 19_800, 12, 4],
    ['Chupetín Pico Dulce', 'Arcor', golosinas, arcor, 50, 9_000, 8, 2],
    ['Bon o Bon Leche', 'Arcor', golosinas, arcor, 30, 15_600, 2, 3],
    ['Mantecol 110 g', 'Georgalos', golosinas, georgalos, 20, 32_500, 6, 2],
    ['Galletitas Oreo 118 g', 'Oreo', galletitas, mondelez, 24, 27_400, 15, 5],
    ['Galletitas Rumba', 'Bagley', galletitas, arcor, 30, 22_100, 0, 4],
    ['Chicle Beldent Menta', 'Beldent', chicles, mondelez, 20, 11_900, 25, 5],
    ['Caramelos Butter Toffees', 'Arcor', chicles, arcor, 12, 16_400, 9, 0],
    ['Agua mineral 500 ml', 'Villavicencio', bebidas, null as unknown as string, 12, 8_700, 3, 0],
  ]
  const admin = ctx.users().find((u) => u.role === 'Admin')!
  seedProducts.forEach(([name, brand, categoryId, supplierId, units, price, bulks, min], i) => {
    const p: Product = {
      id: randomUUID(), code: `P${String(++productSeq).padStart(5, '0')}`, name, brand, categoryId, preferredSupplierId: supplierId ?? null,
      presentationId: randomUUID(), unitsPerBulk: units, price, barcode: withCheckDigit(`77900${String(40000 + i * 37).padStart(7, '0')}`),
      minStock: min, isActive: true, rowVersion: 1, updatedAt: null,
    }
    products.push(p)
    stock.set(p.id, 0)
    if (bulks > 0) addMovement(p.id, 'InitialLoad', bulks * units, 'Carga inicial (datos de ejemplo)', 'None', null, admin.id, daysAgo(3))
  })

  const sellers = ctx.users().filter((u) => u.role === 'Salesperson')
  const names = ['Kiosco El Pibe', 'Maxikiosco 24 hs', 'Drugstore La Esquina', 'Kiosco Don Tito', 'Despensa Mary', 'Kiosco Escolar San Martín', 'Polirrubro Los Hermanos', 'Kiosco La Parada']
  names.forEach((businessName, i) =>
    customers.push({ id: randomUUID(), code: `C${String(++customerSeq).padStart(5, '0')}`, businessName, salespersonId: i === 7 ? null : (sellers[i % sellers.length]?.id ?? null), isActive: true, rowVersion: 1, createdAt: daysAgo(10 - i) }),
  )
}

function addMovement(productId: string, type: string, quantity: number, reason: string | null, referenceType: string, referenceId: string | null, userId: string, at = nowIso()) {
  const balance = (stock.get(productId) ?? 0) + quantity
  stock.set(productId, balance)
  movements.push({ id: randomUUID(), productId, occurredAt: at, type, quantity, balanceAfter: balance, reason, referenceType, referenceId, userId })
}

// ---------------------------------------------------------------- DTOs
function stockLevel(p: Product) {
  const baseUnits = stock.get(p.id) ?? 0
  const bulks = Math.floor(baseUnits / p.unitsPerBulk)
  const status = bulks <= 0 ? 'Out' : p.minStock > 0 && bulks <= p.minStock ? 'Low' : 'Ok'
  return { baseUnits, bulks, looseUnits: baseUnits % p.unitsPerBulk, status }
}
const productDto = (p: Product) => ({
  id: p.id, code: p.code, name: p.name, brand: p.brand, categoryId: p.categoryId,
  categoryName: categories.find((c) => c.id === p.categoryId)?.name ?? null,
  preferredSupplierId: p.preferredSupplierId, preferredSupplierName: suppliers.find((s) => s.id === p.preferredSupplierId)?.name ?? null,
  presentationId: p.presentationId, presentationName: 'Bulto', unitsPerBulk: p.unitsPerBulk, price: p.price, barcode: p.barcode,
  minStock: p.minStock, stock: stockLevel(p), isActive: p.isActive, canChangeUnitsPerBulk: !movements.some((m) => m.productId === p.id),
  rowVersion: p.rowVersion, updatedAt: p.updatedAt,
})
const userName = (ctx: MockContext, id: string | null) => ctx.users().find((u) => u.id === id)?.fullName ?? null
const customerDto = (ctx: MockContext, c: Customer) => ({ ...c, salespersonName: userName(ctx, c.salespersonId) })
function receiptLineDto(l: ReceiptLine) {
  const p = products.find((x) => x.id === l.productId)
  return {
    id: l.id, productId: p?.id ?? null, productCode: p?.code ?? null, productName: p?.name ?? null, rawDescription: l.rawDescription ?? p?.name ?? '',
    presentationId: p ? l.presentationId : null, presentationName: p ? 'Bulto' : null, unitsPerPresentation: p?.unitsPerBulk ?? null,
    quantity: l.quantity, unitCost: l.unitCost, subtotal: round2(l.quantity * l.unitCost), supplierProductCode: l.supplierProductCode,
  }
}
const totalCost = (r: Receipt) => round2(r.lines.reduce((acc, l) => acc + l.quantity * l.unitCost, 0))
const receiptDto = (ctx: MockContext, r: Receipt) => ({
  id: r.id, status: r.status, source: r.source, supplierId: r.supplierId, supplierName: suppliers.find((s) => s.id === r.supplierId)?.name ?? null,
  supplierInvoiceNumber: r.supplierInvoiceNumber, invoiceDate: r.invoiceDate, notes: r.notes, totalCost: totalCost(r), createdAt: r.createdAt,
  createdByName: userName(ctx, r.createdById), confirmedAt: r.confirmedAt, confirmedByName: userName(ctx, r.confirmedById), rowVersion: r.rowVersion,
  lines: r.lines.map(receiptLineDto), scan: r.source === 'InvoiceScan' ? r.scan : null,
})

// ---------------------------------------------------------------- helpers
const terms = (s: string | null) => (s ?? '').trim().toLowerCase().split(/\s+/).filter(Boolean)
function matchesProduct(p: Product, search: string | null) {
  const raw = (search ?? '').trim().replace(/[\s-]/g, '')
  if (/^\d{8,}$/.test(raw)) return p.barcode === raw || p.code === raw
  return terms(search).every((t) => [p.name, p.brand ?? '', p.code].some((f) => f.toLowerCase().includes(t)))
}
function paged<T>(items: T[], url: URL) {
  const page = Math.max(Number(url.searchParams.get('page') ?? 1) || 1, 1)
  const pageSize = Math.min(Math.max(Number(url.searchParams.get('pageSize') ?? 25) || 25, 1), 100)
  return { items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize }
}
const bool = (v: string | null) => (v === null ? undefined : v === 'true')
const backOffice = (u: AuthUser) => u.role === 'Admin' || u.role === 'Warehouse'
const sales = (u: AuthUser) => u.role === 'Admin' || u.role === 'Salesperson'

/** Devuelve true si atendió la ruta. */
export async function handleCatalog(ctx: MockContext, req: IncomingMessage, res: ServerResponse, url: URL, user: AuthUser): Promise<boolean> {
  seed(ctx)
  const { send, problem, readJson } = ctx
  const path = url.pathname
  const method = req.method ?? 'GET'
  const q = url.searchParams
  const forbid = () => (problem(res, 403, 'forbidden', 'Tu rol no tiene acceso a esta operación.'), true)
  const invalid = (errors: Record<string, string[]>) => (problem(res, 400, 'validation_error', 'Revisá los campos marcados.', errors), true)
  const idMatch = (base: string) => path.match(new RegExp(`^${base}/([^/]+)(?:/([a-z-]+))?$`))

  // ---------- Categorías ----------
  if (path === '/api/categories' && method === 'GET') {
    const active = bool(q.get('isActive'))
    send(res, 200, categories.filter((c) => active === undefined || c.isActive === active).sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => ({ ...c, productCount: products.filter((p) => p.categoryId === c.id).length })))
    return true
  }
  if (path.startsWith('/api/categories')) {
    if (!backOffice(user)) return forbid()
    const m = idMatch('/api/categories')
    const body = method === 'POST' || method === 'PUT' ? await readJson<{ name?: string }>(req) : {}
    const name = body.name?.trim() ?? ''
    if ((path === '/api/categories' && method === 'POST') || (m && !m[2] && method === 'PUT')) {
      if (!name) return invalid({ name: ['El nombre es obligatorio.'] })
      if (categories.some((c) => c.name.toLowerCase() === name.toLowerCase() && c.id !== m?.[1])) return (problem(res, 409, 'category_name_taken', `Ya existe la categoría '${name}'.`), true)
      if (m) { const c = categories.find((x) => x.id === m[1]); if (!c) return (problem(res, 404, 'not_found', 'No se encontró la categoría.'), true); c.name = name; send(res, 200, { ...c, productCount: products.filter((p) => p.categoryId === c.id).length }); return true }
      const c = { id: randomUUID(), name, isActive: true }; categories.push(c); send(res, 201, { ...c, productCount: 0 }); return true
    }
    if (m && (m[2] === 'activate' || m[2] === 'deactivate')) { const c = categories.find((x) => x.id === m[1]); if (c) c.isActive = m[2] === 'activate'; send(res, 204); return true }
  }

  // ---------- Proveedores ----------
  if (path.startsWith('/api/suppliers')) {
    if (!backOffice(user)) return forbid()
    if (path === '/api/suppliers' && method === 'GET') {
      const active = bool(q.get('isActive'))
      send(res, 200, suppliers.filter((s) => (active === undefined || s.isActive === active) && terms(q.get('search')).every((t) => s.name.toLowerCase().includes(t) || (s.taxId ?? '').includes(t))).sort((a, b) => a.name.localeCompare(b.name)))
      return true
    }
    const m = idMatch('/api/suppliers')
    if ((path === '/api/suppliers' && method === 'POST') || (m && !m[2] && method === 'PUT')) {
      const body = await readJson<{ name?: string; taxId?: string | null; phone?: string | null }>(req)
      const name = body.name?.trim() ?? ''
      const taxId = body.taxId ? body.taxId.replace(/[-. ]/g, '') : null
      if (!name) return invalid({ name: ['El nombre es obligatorio.'] })
      if (taxId && !/^\d{11}$/.test(taxId)) return invalid({ taxId: ['El CUIT tiene que tener 11 números (con o sin guiones).'] })
      if (suppliers.some((s) => s.name.toLowerCase() === name.toLowerCase() && s.id !== m?.[1])) return (problem(res, 409, 'supplier_name_taken', `Ya existe el proveedor '${name}'.`), true)
      if (taxId && suppliers.some((s) => s.taxId === taxId && s.id !== m?.[1])) return (problem(res, 409, 'supplier_tax_id_taken', `Ya hay un proveedor con el CUIT ${taxId}.`), true)
      if (m) { const s = suppliers.find((x) => x.id === m[1])!; Object.assign(s, { name, taxId, phone: body.phone?.trim() || null }); send(res, 200, s); return true }
      const s = { id: randomUUID(), name, taxId, phone: body.phone?.trim() || null, isActive: true }; suppliers.push(s); send(res, 201, s); return true
    }
    if (m && (m[2] === 'activate' || m[2] === 'deactivate')) { const s = suppliers.find((x) => x.id === m[1]); if (s) s.isActive = m[2] === 'activate'; send(res, 204); return true }
  }

  // ---------- Configuración (Fase 6) ----------
  if (path === '/api/settings/business' && method === 'GET') {
    send(res, 200, {
      name: 'Distribuidora Chiple', legalName: 'Chiple Distribuciones S.R.L.', taxId: '30-71234567-8', taxCondition: 'Responsable Inscripto',
      address: 'San Martín 1234, Monteros, Tucumán', phone: '381 555-1234', email: 'ventas@chiple.com.ar', logoUrl: '/pwa-192x192.png',
      footer: 'Gracias por su compra. Revise la mercadería al recibirla.',
    })
    return true
  }

  // ---------- Cortes de stock y ajustes (Fase 5) ----------
  if (path === '/api/stock/adjustments' && method === 'POST') {
    if (user.role !== 'Admin') return forbid()
    const b = await readJson<{ productId?: string; newBaseUnits?: number; expectedCurrentBaseUnits?: number; reason?: string; detail?: string | null }>(req)
    const p = products.find((x) => x.id === b.productId)
    if (!p) return (problem(res, 404, 'not_found', 'No se encontró el producto.'), true)
    if (!b.reason || !ADJUSTMENT_LABELS[b.reason]) return invalid({ reason: ['Elegí el motivo del ajuste.'] })
    if (b.reason === 'other' && !b.detail?.trim()) return invalid({ detail: ['Contá qué pasó.'] })
    if (b.newBaseUnits === undefined || b.newBaseUnits < 0) return invalid({ newBaseUnits: ['El stock no puede quedar negativo.'] })
    const current = stock.get(p.id) ?? 0
    if (current !== b.expectedCurrentBaseUnits)
      return (problem(res, 409, 'stock_changed', `El stock de '${p.name}' cambió mientras ajustabas (ahora hay ${current} unidades). Revisalo y volvé a intentar.`), true)
    if (b.newBaseUnits === current) return (problem(res, 422, 'adjustment_no_change', 'El stock nuevo es igual al actual: no hay nada para ajustar.'), true)
    const label = ADJUSTMENT_LABELS[b.reason]
    addMovement(p.id, 'ManualAdjustment', b.newBaseUnits - current, b.detail?.trim() ? `${label}: ${b.detail.trim()}` : label!, 'None', null, user.id)
    send(res, 200, productDto(p)); return true
  }
  if (path.startsWith('/api/stock-counts')) {
    if (!backOffice(user)) return forbid()
    if (path === '/api/stock-counts' && method === 'GET') {
      const list = stockCounts.filter((c) => !q.get('status') || c.status === q.get('status')).sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      send(res, 200, paged(list.map((c) => countListItem(ctx, c)), url)); return true
    }
    if (path === '/api/stock-counts' && method === 'POST') {
      if (stockCounts.some((c) => c.status === 'Open')) return (problem(res, 409, 'stock_count_already_open', 'Ya hay un corte de stock abierto. Cerralo o anulalo antes de empezar otro.'), true)
      const b = await readJson<{ notes?: string | null }>(req)
      const c: StockCount = { id: randomUUID(), status: 'Open', notes: b.notes?.trim() || null, startedAt: nowIso(), startedById: user.id, closedAt: null, closedById: null, lines: [] }
      stockCounts.push(c); send(res, 201, countDto(ctx, c)); return true
    }
    const lm = path.match(/^\/api\/stock-counts\/([^/]+)\/lines\/([^/]+)$/)
    const m = lm ? null : idMatch('/api/stock-counts')
    const c = stockCounts.find((x) => x.id === (lm?.[1] ?? m?.[1]))
    if (!c) return (problem(res, 404, 'not_found', 'No se encontró el corte de stock.'), true)
    if (m && !m[2] && method === 'GET') { send(res, 200, countDto(ctx, c)); return true }
    if (c.status !== 'Open') return (problem(res, 422, 'stock_count_not_open', 'El corte de stock ya no está abierto.'), true)
    if (lm && method === 'PUT') {
      const p = products.find((x) => x.id === lm[2])
      if (!p) return (problem(res, 404, 'not_found', 'No se encontró el producto.'), true)
      const b = await readJson<{ countedBaseUnits?: number }>(req)
      if (b.countedBaseUnits === undefined || b.countedBaseUnits < 0) return invalid({ countedBaseUnits: ['La cantidad contada no puede ser negativa.'] })
      const line: CountLine = { productId: p.id, counted: b.countedBaseUnits, theoretical: stock.get(p.id) ?? 0, countedById: user.id, countedAt: nowIso() }
      c.lines = [...c.lines.filter((l) => l.productId !== p.id), line]
      send(res, 200, countLineDto(ctx, line)); return true
    }
    if (lm && method === 'DELETE') { c.lines = c.lines.filter((l) => l.productId !== lm[2]); send(res, 204); return true }
    if (m?.[2] === 'close' && method === 'POST') {
      if (c.lines.length === 0) return (problem(res, 422, 'stock_count_empty', 'No se puede cerrar un corte sin conteos.'), true)
      for (const l of c.lines) {
        const diff = l.counted - l.theoretical
        if (diff === 0) continue
        const current = stock.get(l.productId) ?? 0
        const target = Math.max(0, current + diff)
        if (target !== current) addMovement(l.productId, 'StockCountAdjustment', target - current, `Corte de stock${c.notes ? ` (${c.notes})` : ''}: contado ${l.counted}, sistema ${l.theoretical}`, 'StockCount', c.id, user.id)
      }
      Object.assign(c, { status: 'Closed', closedAt: nowIso(), closedById: user.id })
      send(res, 200, countDto(ctx, c)); return true
    }
    if (m?.[2] === 'cancel' && method === 'POST') {
      Object.assign(c, { status: 'Cancelled', closedAt: nowIso(), closedById: user.id })
      send(res, 200, countDto(ctx, c)); return true
    }
  }

  // ---------- Productos ----------
  if (path === '/api/stock/summary' && method === 'GET') {
    if (!backOffice(user)) return forbid()
    const levels = products.filter((p) => p.isActive).map((p) => stockLevel(p).status)
    send(res, 200, { ok: levels.filter((s) => s === 'Ok').length, low: levels.filter((s) => s === 'Low').length, out: levels.filter((s) => s === 'Out').length })
    return true
  }
  if (path.startsWith('/api/products')) {
    if (!backOffice(user)) return forbid()
    if (path === '/api/products' && method === 'GET') {
      const active = bool(q.get('isActive'))
      const list = products
        .filter((p) => matchesProduct(p, q.get('search')))
        .filter((p) => !q.get('categoryId') || p.categoryId === q.get('categoryId'))
        .filter((p) => !q.get('supplierId') || p.preferredSupplierId === q.get('supplierId'))
        .filter((p) => active === undefined || p.isActive === active)
        .filter((p) => !q.get('stockStatus') || stockLevel(p).status === q.get('stockStatus'))
        .sort((a, b) => a.name.localeCompare(b.name))
      send(res, 200, paged(list.map(productDto), url)); return true
    }
    if (path === '/api/products/brands') { send(res, 200, [...new Set(products.map((p) => p.brand).filter(Boolean))].sort()); return true }

    const m = idMatch('/api/products')
    if ((path === '/api/products' && method === 'POST') || (m && !m[2] && method === 'PUT')) {
      const b = await readJson<{ code?: string | null; name?: string; brand?: string | null; categoryId?: string | null; preferredSupplierId?: string | null; barcode?: string | null; unitsPerBulk?: number; price?: number; minStock?: number; rowVersion?: number }>(req)
      const errors: Record<string, string[]> = {}
      if (!b.name?.trim()) errors.name = ['El nombre es obligatorio.']
      const barcode = b.barcode ? b.barcode.replace(/[\s-]/g, '') : null
      if (barcode && !isValidGs1(barcode)) errors.barcode = ['Código de barras inválido: tiene que ser un EAN-8, EAN-13 o DUN-14 con su dígito verificador.']
      if (!Number.isInteger(b.unitsPerBulk) || b.unitsPerBulk! < 1) errors.unitsPerBulk = ['Las unidades por bulto van de 1 a 10.000.']
      if (typeof b.price !== 'number' || b.price < 0) errors.price = ['El precio no puede ser negativo.']
      if (Object.keys(errors).length) return invalid(errors)
      const existing = m ? products.find((p) => p.id === m[1]) : undefined
      if (m && !existing) return (problem(res, 404, 'not_found', 'No se encontró el producto.'), true)
      if (existing && b.rowVersion !== undefined && b.rowVersion !== existing.rowVersion) return (problem(res, 409, 'concurrency_conflict', 'Otro usuario modificó este producto mientras lo editabas. Cerrá el formulario y volvé a abrirlo.'), true)
      const code = b.code?.trim().toUpperCase() || existing?.code || `P${String(++productSeq).padStart(5, '0')}`
      if (products.some((p) => p.code === code && p.id !== existing?.id)) return (problem(res, 409, 'product_code_taken', `Ya existe un producto con el código '${code}'.`), true)
      if (barcode && products.some((p) => p.barcode === barcode && p.id !== existing?.id)) return (problem(res, 409, 'barcode_taken', `El código de barras ${barcode} ya está cargado en otro producto.`), true)
      const price = round2(b.price!)
      if (existing && price !== existing.price && user.role !== 'Admin') return (problem(res, 403, 'price_change_forbidden', 'Solo un administrador puede cambiar precios.'), true)
      if (existing && b.unitsPerBulk !== existing.unitsPerBulk && movements.some((x) => x.productId === existing.id))
        return (problem(res, 422, 'units_per_bulk_locked', 'No se pueden cambiar las unidades por bulto de un producto que ya tuvo movimientos de stock. Creá un producto nuevo.'), true)
      const data = { code, name: b.name!.trim(), brand: b.brand?.trim() || null, categoryId: b.categoryId ?? null, preferredSupplierId: b.preferredSupplierId ?? null, barcode, unitsPerBulk: b.unitsPerBulk!, price, minStock: b.minStock ?? 0 }
      if (existing) { Object.assign(existing, data, { rowVersion: existing.rowVersion + 1, updatedAt: nowIso() }); send(res, 200, productDto(existing)); return true }
      const p: Product = { id: randomUUID(), presentationId: randomUUID(), isActive: true, rowVersion: 1, updatedAt: null, ...data }
      products.push(p); stock.set(p.id, 0); send(res, 201, productDto(p)); return true
    }
    const p = m ? products.find((x) => x.id === m[1]) : undefined
    if (!p) return (problem(res, 404, 'not_found', 'No se encontró el producto.'), true)
    if (!m![2] && method === 'GET') { send(res, 200, productDto(p)); return true }
    if (m![2] === 'movements') {
      const list = movements.filter((x) => x.productId === p.id).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
        .map((x) => ({ ...x, userName: userName(ctx, x.userId) ?? '—' }))
      const pg = paged(list, new URL(url.toString().replace(/pageSize=\d+/, '') + `&pageSize=${q.get('pageSize') ?? 20}`))
      send(res, 200, pg); return true
    }
    if (m![2] === 'activate' || m![2] === 'deactivate') { p.isActive = m![2] === 'activate'; p.rowVersion++; send(res, 204); return true }
  }

  // ---------- Clientes ----------
  if (path.startsWith('/api/customers')) {
    if (!backOffice(user)) return forbid()
    if (path === '/api/customers/salespeople') {
      send(res, 200, ctx.users().filter((u) => u.role === 'Salesperson' && u.isActive).map((u) => ({ id: u.id, fullName: u.fullName })).sort((a, b) => a.fullName.localeCompare(b.fullName)))
      return true
    }
    if (path === '/api/customers' && method === 'GET') {
      const active = bool(q.get('isActive'))
      const list = customers
        .filter((c) => terms(q.get('search')).every((t) => c.businessName.toLowerCase().includes(t) || c.code.toLowerCase().includes(t)))
        .filter((c) => (q.get('unassigned') === 'true' ? c.salespersonId === null : !q.get('salespersonId') || c.salespersonId === q.get('salespersonId')))
        .filter((c) => active === undefined || c.isActive === active)
        .sort((a, b) => a.businessName.localeCompare(b.businessName))
      send(res, 200, paged(list.map((c) => customerDto(ctx, c)), url)); return true
    }
    const m = idMatch('/api/customers')
    if ((path === '/api/customers' && method === 'POST') || (m && !m[2] && method === 'PUT')) {
      const b = await readJson<{ businessName?: string; salespersonId?: string | null; rowVersion?: number }>(req)
      if (!b.businessName?.trim()) return invalid({ businessName: ['El nombre es obligatorio.'] })
      const existing = m ? customers.find((c) => c.id === m[1]) : undefined
      if (existing && b.rowVersion !== undefined && b.rowVersion !== existing.rowVersion) return (problem(res, 409, 'concurrency_conflict', 'Otro usuario modificó este cliente mientras lo editabas. Cerrá el formulario y volvé a abrirlo.'), true)
      if (b.salespersonId && b.salespersonId !== existing?.salespersonId) {
        const sp = ctx.users().find((u) => u.id === b.salespersonId)
        if (!sp || !sp.isActive || sp.role !== 'Salesperson') return (problem(res, 422, 'salesperson_invalid', 'El preventista elegido no existe, está inactivo o no tiene rol Preventista.'), true)
      }
      if (existing) { Object.assign(existing, { businessName: b.businessName.trim(), salespersonId: b.salespersonId ?? null, rowVersion: existing.rowVersion + 1 }); send(res, 200, customerDto(ctx, existing)); return true }
      const c: Customer = { id: randomUUID(), code: `C${String(++customerSeq).padStart(5, '0')}`, businessName: b.businessName.trim(), salespersonId: b.salespersonId ?? null, isActive: true, rowVersion: 1, createdAt: nowIso() }
      customers.push(c); send(res, 201, customerDto(ctx, c)); return true
    }
    const c = m ? customers.find((x) => x.id === m[1]) : undefined
    if (!c) return (problem(res, 404, 'not_found', 'No se encontró el cliente.'), true)
    if (!m![2] && method === 'GET') { send(res, 200, customerDto(ctx, c)); return true }
    if (m![2] === 'activate' || m![2] === 'deactivate') { c.isActive = m![2] === 'activate'; c.rowVersion++; send(res, 204); return true }
  }

  // ---------- Ingresos ----------
  if (path.startsWith('/api/goods-receipts')) {
    if (!backOffice(user)) return forbid()
    if (path === '/api/goods-receipts' && method === 'GET') {
      const list = receipts
        .filter((r) => !q.get('status') || r.status === q.get('status'))
        .filter((r) => !q.get('supplierId') || r.supplierId === q.get('supplierId'))
        .filter((r) => terms(q.get('search')).every((t) => (r.supplierInvoiceNumber ?? '').toLowerCase().includes(t) || (suppliers.find((s) => s.id === r.supplierId)?.name ?? '').toLowerCase().includes(t)))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((r) => {
          const d = receiptDto(ctx, r)
          return { ...d, lineCount: r.lines.length, totalQuantity: r.lines.reduce((a, l) => a + l.quantity, 0), lines: undefined }
        })
      send(res, 200, paged(list, url)); return true
    }
    const dupInvoice0 = (supplierId: string | null, number: string | null) =>
      !!supplierId && !!number && receipts.some((x) => x.status !== 'Discarded' && x.supplierId === supplierId && x.supplierInvoiceNumber === number)
    if (path === '/api/goods-receipts/scan' && method === 'POST') {
      const files = await readMultipartFiles(req)
      if (files.length === 0) return (problem(res, 422, 'invoice_files_required', 'Subí al menos una foto o PDF de la factura.'), true)
      if (files.length > 5) return (problem(res, 422, 'invoice_files_too_many', 'Máximo 5 archivos por factura.'), true)
      await new Promise((r) => setTimeout(r, 1500)) // la IA tarda
      if (files.some((f) => /borrosa/i.test(f))) return (problem(res, 422, 'invoice_not_readable', 'No reconocí una factura en los archivos. Sacá la foto derecha, de cerca y con buena luz.'), true)
      const scan = sampleScan(files.length)
      const supplier = suppliers.find((x) => x.isActive && x.taxId === scan.supplierTaxId?.replace(/\D/g, ''))
      if (dupInvoice0(supplier?.id ?? null, scan.invoiceNumber)) return (problem(res, 409, 'duplicate_supplier_invoice', `La factura ${scan.invoiceNumber} de ${supplier!.name} ya está cargada en otro ingreso.`), true)
      const lines: ReceiptLine[] = scan.lines.map((l) => {
        const learned = supplier && (supplierMappings.get(`${supplier.id}|c:${l.supplierCode?.toUpperCase()}`) ?? supplierMappings.get(`${supplier.id}|d:${l.description.toUpperCase()}`))
        const byEan = l.barcode ? products.find((p) => p.isActive && p.barcode === l.barcode) : undefined
        const p = products.find((x) => x.id === learned && x.isActive) ?? byEan
        const unitCost = l.lineTotal ? round2(l.lineTotal / l.quantity) : (l.unitPrice ?? 0)
        return { id: randomUUID(), productId: p?.id ?? null, presentationId: p?.presentationId ?? null, quantity: Math.max(1, Math.round(l.quantity)), unitCost, rawDescription: l.description, supplierProductCode: l.supplierCode }
      })
      const r: Receipt = {
        id: randomUUID(), status: 'Draft', source: 'InvoiceScan', supplierId: supplier?.id ?? null, supplierInvoiceNumber: scan.invoiceNumber,
        invoiceDate: scan.invoiceDate, notes: null, lines, createdAt: nowIso(), createdById: user.id, confirmedAt: null, confirmedById: null, rowVersion: 1, scan,
      }
      receipts.push(r); send(res, 201, receiptDto(ctx, r)); return true
    }
    const m = idMatch('/api/goods-receipts')
    const dupInvoice = (r: Pick<Receipt, 'id' | 'supplierId' | 'supplierInvoiceNumber'>) =>
      !!r.supplierId && !!r.supplierInvoiceNumber && receipts.some((x) => x.id !== r.id && x.status !== 'Discarded' && x.supplierId === r.supplierId && x.supplierInvoiceNumber === r.supplierInvoiceNumber)
    if ((path === '/api/goods-receipts' && method === 'POST') || (m && !m[2] && method === 'PUT')) {
      const b = await readJson<{ supplierId?: string | null; supplierInvoiceNumber?: string | null; invoiceDate?: string | null; notes?: string | null; lines?: { productId: string | null; presentationId?: string | null; quantity: number; unitCost: number; rawDescription?: string | null; supplierProductCode?: string | null }[]; rowVersion?: number }>(req)
      const existing = m ? receipts.find((r) => r.id === m[1]) : undefined
      if (m && !existing) return (problem(res, 404, 'not_found', 'No se encontró el ingreso.'), true)
      if (existing && b.rowVersion !== undefined && b.rowVersion !== existing.rowVersion) return (problem(res, 409, 'concurrency_conflict', 'Otro usuario modificó este ingreso mientras lo tenías abierto. Recargalo para ver los cambios.'), true)
      if (existing && existing.status !== 'Draft') return (problem(res, 422, 'goods_receipt_not_draft', 'El ingreso ya no es un borrador.'), true)
      const lines: ReceiptLine[] = []
      for (const [i, l] of (b.lines ?? []).entries()) {
        if (!Number.isInteger(l.quantity) || l.quantity < 1) return invalid({ [`lines[${i}].quantity`]: ['La cantidad va de 1 a 100.000.'] })
        if (!l.productId) {
          if (!l.rawDescription?.trim()) return invalid({ [`lines[${i}].rawDescription`]: ['Elegí el producto.'] })
          lines.push({ id: randomUUID(), productId: null, presentationId: null, quantity: l.quantity, unitCost: round2(l.unitCost ?? 0), rawDescription: l.rawDescription.trim(), supplierProductCode: l.supplierProductCode ?? null })
          continue
        }
        const p = products.find((x) => x.id === l.productId)
        if (!p) return (problem(res, 422, 'product_not_found', `El renglón ${i + 1} tiene un producto que no existe.`), true)
        if (!p.isActive) return (problem(res, 422, 'product_inactive', `'${p.name}' está inactivo. Activalo antes de ingresarle mercadería.`), true)
        if (!Number.isInteger(l.quantity) || l.quantity < 1) return invalid({ [`lines[${i}].quantity`]: ['La cantidad va de 1 a 100.000.'] })
        lines.push({ id: randomUUID(), productId: p.id, presentationId: l.presentationId ?? p.presentationId, quantity: l.quantity, unitCost: round2(l.unitCost ?? 0), rawDescription: l.rawDescription?.trim() || null, supplierProductCode: l.supplierProductCode ?? null })
      }
      const header = { supplierId: b.supplierId ?? null, supplierInvoiceNumber: b.supplierInvoiceNumber?.trim() || null, invoiceDate: b.invoiceDate ?? null, notes: b.notes ?? null }
      if (dupInvoice({ id: existing?.id ?? '', ...header })) return (problem(res, 409, 'duplicate_supplier_invoice', `La factura ${header.supplierInvoiceNumber} de ese proveedor ya está cargada en otro ingreso.`), true)
      if (existing) { Object.assign(existing, header, { lines, rowVersion: existing.rowVersion + 1 }); send(res, 200, receiptDto(ctx, existing)); return true }
      const r: Receipt = { id: randomUUID(), status: 'Draft', source: 'Manual', ...header, lines, createdAt: nowIso(), createdById: user.id, confirmedAt: null, confirmedById: null, rowVersion: 1, scan: null }
      receipts.push(r); send(res, 201, receiptDto(ctx, r)); return true
    }
    const r = m ? receipts.find((x) => x.id === m[1]) : undefined
    if (!r) return (problem(res, 404, 'not_found', 'No se encontró el ingreso.'), true)
    if (!m![2] && method === 'GET') { send(res, 200, receiptDto(ctx, r)); return true }
    if (m![2] === 'confirm' && method === 'POST') {
      const b = await readJson<{ rowVersion?: number }>(req)
      if (b.rowVersion !== undefined && b.rowVersion !== r.rowVersion) return (problem(res, 409, 'concurrency_conflict', 'Otro usuario modificó este ingreso mientras lo tenías abierto. Recargalo para ver los cambios.'), true)
      if (r.status !== 'Draft') return (problem(res, 422, 'goods_receipt_not_draft', 'El ingreso ya no es un borrador.'), true)
      if (r.lines.length === 0) return (problem(res, 422, 'goods_receipt_empty', 'El ingreso no tiene renglones.'), true)
      const unmatched = r.lines.filter((l) => !l.productId).length
      if (unmatched > 0) return (problem(res, 422, 'goods_receipt_unmatched_lines', `Hay ${unmatched} renglón(es) sin asociar a un producto.`), true)
      if (dupInvoice(r)) return (problem(res, 409, 'duplicate_supplier_invoice', `La factura ${r.supplierInvoiceNumber} de ese proveedor ya está cargada en otro ingreso.`), true)
      const supplierName = suppliers.find((s) => s.id === r.supplierId)?.name
      const reason = ['Ingreso', supplierName, r.supplierInvoiceNumber && `fact. ${r.supplierInvoiceNumber}`].filter(Boolean).join(' ')
      const perProduct = new Map<string, number>()
      for (const l of r.lines) perProduct.set(l.productId!, (perProduct.get(l.productId!) ?? 0) + l.quantity * products.find((p) => p.id === l.productId)!.unitsPerBulk)
      if (r.source === 'InvoiceScan' && r.supplierId)
        for (const l of r.lines.filter((x) => x.rawDescription))
          supplierMappings.set(l.supplierProductCode ? `${r.supplierId}|c:${l.supplierProductCode.toUpperCase()}` : `${r.supplierId}|d:${l.rawDescription!.toUpperCase()}`, l.productId!)
      for (const [productId, units] of perProduct) addMovement(productId, 'GoodsReceipt', units, reason, 'GoodsReceipt', r.id, user.id)
      Object.assign(r, { status: 'Confirmed', confirmedAt: nowIso(), confirmedById: user.id, rowVersion: r.rowVersion + 1 })
      send(res, 200, receiptDto(ctx, r)); return true
    }
    if (m![2] === 'discard' && method === 'POST') {
      if (r.status !== 'Draft') return (problem(res, 422, 'goods_receipt_not_draft', 'El ingreso ya no es un borrador.'), true)
      r.status = 'Discarded'; r.rowVersion++; send(res, 204); return true
    }
  }

  // ---------- Preventa ----------
  if (path.startsWith('/api/sales/')) {
    if (!sales(user)) return forbid()
    if (path === '/api/sales/catalog') {
      const search = q.get('search')
      const exact = (search ?? '').trim().toUpperCase()
      const list = products
        .filter((p) => p.isActive && matchesProduct(p, search) && (!q.get('categoryId') || p.categoryId === q.get('categoryId')))
        .sort((a, b) => Number(b.code === exact || b.barcode === exact) - Number(a.code === exact || a.barcode === exact) || a.name.localeCompare(b.name))
        .slice(0, Math.min(Number(q.get('limit') ?? 30) || 30, 100))
        .map(salesItem)
      send(res, 200, list); return true
    }
    if (path === '/api/sales/catalog/snapshot') {
      send(res, 200, { generatedAt: nowIso(), items: products.filter((p) => p.isActive).sort((a, b) => a.name.localeCompare(b.name)).map(salesItem) })
      return true
    }
    if (path === '/api/sales/orders' && method === 'POST') return placeOrder(ctx, req, res, user)
    if (path === '/api/sales/orders' && method === 'GET') {
      const list = orders.filter((o) => o.salespersonId === user.id && (!q.get('customerId') || o.customerId === q.get('customerId')))
      send(res, 200, paged(sortOrders(list).map(orderListItem), url)); return true
    }
    const om = path.match(/^\/api\/sales\/orders\/([^/]+)$/)
    if (om && method === 'GET') {
      const o = orders.find((x) => x.id === om[1])
      if (!o || (user.role !== 'Admin' && o.salespersonId !== user.id)) return (problem(res, 404, 'not_found', `No se encontró el pedido '${om[1]}'.`), true)
      send(res, 200, orderDto(ctx, o)); return true
    }
    if (path === '/api/sales/customers') {
      const list = customers
        .filter((c) => c.isActive && (user.role === 'Admin' || c.salespersonId === user.id))
        .filter((c) => terms(q.get('search')).every((t) => c.businessName.toLowerCase().includes(t) || c.code.toLowerCase().includes(t)))
        .sort((a, b) => a.businessName.localeCompare(b.businessName))
      send(res, 200, list.map((c) => customerDto(ctx, c))); return true
    }
  }

  // ---------- Pedidos (back-office) ----------
  if (path.startsWith('/api/orders')) {
    if (!backOffice(user)) return forbid()
    if (path === '/api/orders' && method === 'GET') {
      const from = q.get('from'), to = q.get('to')
      const start = from ? Date.parse(`${from}T00:00:00-03:00`) : -Infinity
      const end = to ? Date.parse(`${to}T00:00:00-03:00`) + 86_400_000 : Infinity
      const search = q.get('search')?.trim() ?? ''
      const num = search.match(/^(?:[Rr]\s*)?(?:(\d{1,4})\s*-\s*)?(\d{1,8})$/)
      const list = orders
        .filter((o) => Date.parse(o.confirmedAt) >= start && Date.parse(o.confirmedAt) < end)
        .filter((o) => !q.get('salespersonId') || o.salespersonId === q.get('salespersonId'))
        .filter((o) => !q.get('customerId') || o.customerId === q.get('customerId'))
        .filter((o) => !q.get('status') || o.status === q.get('status'))
        .filter((o) => (num ? o.noteNumber === Number(num[2]) : terms(search).every((t) => o.customerName.toLowerCase().includes(t) || o.customerCode.toLowerCase().includes(t))))
      send(res, 200, paged(sortOrders(list).map(orderListItem), url)); return true
    }
    const m = idMatch('/api/orders')
    const o = m ? orders.find((x) => x.id === m[1]) : undefined
    if (!o) return (problem(res, 404, 'not_found', 'No se encontró el pedido.'), true)
    if (!m![2] && method === 'GET') { send(res, 200, orderDto(ctx, o)); return true }
    if (m![2] === 'cancel' && method === 'POST') {
      if (user.role !== 'Admin') return (problem(res, 403, 'forbidden', 'Tu rol no tiene acceso a esta operación.'), true)
      const b = await readJson<{ reason?: string }>(req)
      if (!b.reason?.trim()) return invalid({ reason: ['Indicá el motivo de la anulación.'] })
      if (o.status === 'Cancelled') return (problem(res, 409, 'order_already_cancelled', 'El pedido ya estaba anulado.'), true)
      const reason = b.reason.trim()
      Object.assign(o, { status: 'Cancelled', cancelledAt: nowIso(), cancelledById: user.id, cancellationReason: reason })
      const perProduct = new Map<string, number>()
      for (const l of o.lines) perProduct.set(l.productId, (perProduct.get(l.productId) ?? 0) + l.quantity * l.unitsPerPresentation)
      for (const [productId, units] of perProduct) addMovement(productId, 'OrderCancellation', units, `Anulación ${noteNumber(o)}: ${reason}`, 'Order', o.id, user.id)
      send(res, 200, orderDto(ctx, o)); return true
    }
  }

  return false
}

// ---------------------------------------------------------------- cortes de stock
function countLineDto(ctx: MockContext, l: CountLine) {
  const p = products.find((x) => x.id === l.productId)!
  const diff = l.counted - l.theoretical
  return {
    productId: p.id, productCode: p.code, productName: p.name, unitsPerBulk: p.unitsPerBulk, price: p.price, countedBaseUnits: l.counted,
    theoreticalBaseUnits: l.theoretical, differenceBaseUnits: diff, differenceValue: round2((diff * p.price) / p.unitsPerBulk),
    countedByName: userName(ctx, l.countedById) ?? '—', countedAt: l.countedAt,
  }
}
const countListItem = (ctx: MockContext, c: StockCount) => ({
  id: c.id, status: c.status, notes: c.notes, startedAt: c.startedAt, startedByName: userName(ctx, c.startedById) ?? '—', closedAt: c.closedAt,
  closedByName: userName(ctx, c.closedById), lineCount: c.lines.length, linesWithDifference: c.lines.filter((l) => l.counted !== l.theoretical).length,
})
function countDto(ctx: MockContext, c: StockCount) {
  const lines = c.lines.map((l) => countLineDto(ctx, l)).sort((a, b) => a.productName.localeCompare(b.productName))
  return {
    ...countListItem(ctx, c), lines,
    missingValue: round2(lines.filter((l) => l.differenceValue < 0).reduce((a, l) => a + l.differenceValue, 0)),
    surplusValue: round2(lines.filter((l) => l.differenceValue > 0).reduce((a, l) => a + l.differenceValue, 0)),
  }
}

// ---------------------------------------------------------------- pedidos
const salesItem = (p: Product) => {
  const d = productDto(p)
  return { id: d.id, code: d.code, name: d.name, brand: d.brand, categoryId: d.categoryId, categoryName: d.categoryName, presentationId: d.presentationId, presentationName: d.presentationName, unitsPerBulk: d.unitsPerBulk, price: d.price, barcode: d.barcode, stock: d.stock }
}
const noteNumber = (o: Order) => `R 0001-${String(o.noteNumber).padStart(8, '0')}`
const sortOrders = (list: Order[]) => [...list].sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt) || b.noteNumber - a.noteNumber)
const orderListItem = (o: Order) => ({
  id: o.id, status: o.status, source: o.source, orderedAt: o.orderedAt, confirmedAt: o.confirmedAt, customerId: o.customerId,
  customerCode: o.customerCode, customerName: o.customerName, salespersonId: o.salespersonId, salespersonName: o.salespersonName,
  paymentCondition: o.paymentCondition, lineCount: o.lines.length, totalQuantity: o.lines.reduce((a, l) => a + l.quantity, 0), total: o.total,
  deliveryNoteNumber: noteNumber(o),
})
const orderDto = (ctx: MockContext, o: Order) => ({
  id: o.id, status: o.status, source: o.source, customerId: o.customerId, customerCode: o.customerCode, customerName: o.customerName,
  salespersonId: o.salespersonId, salespersonName: o.salespersonName, paymentCondition: o.paymentCondition, orderedAt: o.orderedAt,
  confirmedAt: o.confirmedAt, cancelledAt: o.cancelledAt, cancelledByName: userName(ctx, o.cancelledById), cancellationReason: o.cancellationReason,
  notes: o.notes, totalQuantity: o.lines.reduce((a, l) => a + l.quantity, 0), total: o.total,
  deliveryNote: {
    id: o.noteId, number: noteNumber(o), pointOfSale: 1, sequenceNumber: o.noteNumber, issuedAt: o.confirmedAt, customerCode: o.customerCode,
    customerName: o.customerName, customerTaxId: null, customerAddress: null, salespersonName: o.salespersonName, paymentCondition: o.paymentCondition,
    total: o.total, isVoided: o.status === 'Cancelled', voidedAt: o.cancelledAt, voidReason: o.cancellationReason,
  },
  lines: [...o.lines].sort((a, b) => a.productName.localeCompare(b.productName)),
})

interface PlaceOrderBody {
  id?: string; customerId?: string; paymentCondition?: string | null; orderedAt?: string | null; notes?: string | null; takenOffline?: boolean
  lines?: { productId: string; presentationId: string; quantity: number; expectedUnitPrice: number }[]
}

/** Igual que OrderService.PlaceAsync: idempotente por Id, valida TODO contra el estado actual y devuelve todos los conflictos juntos. */
async function placeOrder(ctx: MockContext, req: IncomingMessage, res: ServerResponse, user: AuthUser): Promise<boolean> {
  const { send, problem, readJson } = ctx
  const b = await readJson<PlaceOrderBody>(req)
  const lines = b.lines ?? []
  if (!b.id || !b.customerId || lines.length === 0)
    return (problem(res, 400, 'validation_error', 'Revisá los campos marcados.', { lines: lines.length ? [] : ['El pedido no tiene productos.'] }), true)
  if (new Set(lines.map((l) => l.presentationId)).size !== lines.length)
    return (problem(res, 400, 'validation_error', 'Revisá los campos marcados.', { lines: ['Hay productos repetidos: sumá las cantidades en un solo renglón.'] }), true)

  const existing = orders.find((o) => o.id === b.id)
  if (existing) {
    if (existing.salespersonId !== user.id) return (problem(res, 409, 'order_id_taken', 'Ya existe otro pedido con ese identificador.'), true)
    send(res, 200, orderDto(ctx, existing)); return true
  }

  const customer = customers.find((c) => c.id === b.customerId)
  if (!customer) return (problem(res, 404, 'not_found', `No se encontró el cliente '${b.customerId}'.`), true)
  if (user.role !== 'Admin' && customer.salespersonId !== user.id) return (problem(res, 403, 'customer_not_in_portfolio', 'Ese cliente no pertenece a tu cartera.'), true)
  if (!customer.isActive) return (problem(res, 422, 'customer_inactive', `El cliente '${customer.businessName}' está inactivo.`), true)

  const issues: unknown[] = []
  const required = new Map<string, number>()
  const valid: { index: number; line: (typeof lines)[number]; product: Product }[] = []
  lines.forEach((line, index) => {
    const p = products.find((x) => x.id === line.productId)
    if (!p || !p.isActive || p.presentationId !== line.presentationId) {
      issues.push({ lineIndex: index, productId: line.productId, presentationId: line.presentationId, productName: p?.name ?? 'Producto inexistente', reason: 'product_unavailable', expectedUnitPrice: line.expectedUnitPrice, currentUnitPrice: null, requestedQuantity: line.quantity, availableQuantity: null })
      return
    }
    const available = Math.floor((stock.get(p.id) ?? 0) / p.unitsPerBulk)
    if (round2(line.expectedUnitPrice) !== p.price)
      issues.push({ lineIndex: index, productId: p.id, presentationId: p.presentationId, productName: p.name, reason: 'price_changed', expectedUnitPrice: line.expectedUnitPrice, currentUnitPrice: p.price, requestedQuantity: line.quantity, availableQuantity: available })
    required.set(p.id, (required.get(p.id) ?? 0) + line.quantity * p.unitsPerBulk)
    valid.push({ index, line, product: p })
  })
  for (const v of valid) {
    if ((required.get(v.product.id) ?? 0) > (stock.get(v.product.id) ?? 0))
      issues.push({ lineIndex: v.index, productId: v.product.id, presentationId: v.product.presentationId, productName: v.product.name, reason: 'insufficient_stock', expectedUnitPrice: v.line.expectedUnitPrice, currentUnitPrice: v.product.price, requestedQuantity: v.line.quantity, availableQuantity: Math.floor((stock.get(v.product.id) ?? 0) / v.product.unitsPerBulk) })
  }
  if (issues.length > 0) {
    issues.sort((a, b) => (a as { lineIndex: number }).lineIndex - (b as { lineIndex: number }).lineIndex)
    send(res, 409, { status: 409, title: 'El pedido cambió', detail: 'El pedido no se pudo confirmar: cambiaron precios o stock. Revisalo y volvé a enviarlo.', code: 'order_conflict', issues, traceId: randomUUID() })
    return true
  }

  const now = nowIso()
  const orderLines: OrderLine[] = valid.map(({ line, product: p }) => ({
    id: randomUUID(), productId: p.id, presentationId: p.presentationId, productCode: p.code, productName: p.name, presentationName: 'Bulto',
    unitsPerPresentation: p.unitsPerBulk, quantity: line.quantity, unitPrice: p.price, subtotal: round2(p.price * line.quantity),
  }))
  const orderedAt = b.orderedAt && Date.parse(b.orderedAt) <= Date.now() ? b.orderedAt : now
  const order: Order = {
    id: b.id, status: 'Confirmed', source: b.takenOffline ? 'OfflineSync' : 'Online', customerId: customer.id, customerCode: customer.code,
    customerName: customer.businessName, salespersonId: user.id, salespersonName: user.fullName, paymentCondition: b.paymentCondition ?? 'Cash',
    orderedAt, confirmedAt: now, cancelledAt: null, cancelledById: null, cancellationReason: null, notes: b.notes?.trim() || null,
    total: round2(orderLines.reduce((a, l) => a + l.subtotal, 0)), lines: orderLines, noteId: randomUUID(), noteNumber: ++deliveryNoteSeq,
  }
  orders.push(order)
  for (const [productId, units] of required) addMovement(productId, 'Sale', -units, `Venta ${noteNumber(order)} ${customer.businessName}`, 'Order', order.id, user.id)
  send(res, 201, orderDto(ctx, order))
  return true
}

// ---------------------------------------------------------------- Fase 7 (factura por foto)
/** Nombres de los archivos de un multipart (el mock no los lee: simula lo que devolvería la IA). */
async function readMultipartFiles(req: IncomingMessage): Promise<string[]> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const raw = Buffer.concat(chunks).toString('latin1')
  return [...raw.matchAll(/name="files"; filename="([^"]*)"/g)].map((m) => m[1] ?? '')
}

/** Factura de ejemplo de Arcor (mismo CUIT que el proveedor sembrado): 2 productos conocidos, 1 por EAN, 1 nuevo. */
function sampleScan(pages: number): Scan {
  const byName = (name: string) => products.find((p) => p.name === name)
  const pico = byName('Chupetín Pico Dulce')
  const number = `0005-${String(1200 + ++scanSeq).padStart(8, '0')}`
  const lines: ScanLine[] = [
    { description: 'CHUPETIN PICO DULCE X 50', supplierCode: '10023', barcode: pico?.barcode ?? null, quantity: 5, unitsPerPackage: 50, unitPrice: 7_200, discountPercent: null, lineTotal: 36_000 },
    { description: 'BON O BON LECHE 30U', supplierCode: '10871', barcode: null, quantity: 3, unitsPerPackage: 30, unitPrice: 12_480, discountPercent: null, lineTotal: 37_440 },
    { description: 'CARAMELO BUTTER TOFFEES CHOC X 10', supplierCode: '20110', barcode: null, quantity: 2, unitsPerPackage: 10, unitPrice: 13_120, discountPercent: 5, lineTotal: 24_928 },
    { description: 'TURRON ARCOR 25G X 50', supplierCode: '30544', barcode: withCheckDigit('779004001234'), quantity: 4, unitsPerPackage: 50, unitPrice: 15_900, discountPercent: null, lineTotal: 63_600 },
  ]
  const subtotal = round2(lines.reduce((a, l) => a + (l.lineTotal ?? 0), 0))
  return {
    isInvoice: true, supplierName: 'ARCOR S.A.I.C.', supplierTaxId: '30-50279317-5', invoiceType: 'A', invoiceNumber: number,
    invoiceDate: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10), subtotal, total: round2(subtotal * 1.21), lines,
    warnings: pages > 1 ? [] : ['Renglón 3: el precio unitario se lee con dificultad.'], model: 'mock',
  }
}
