// Contratos de la API (espejo de los DTOs de Chiple.Application).

export const USER_ROLES = ['Admin', 'Warehouse', 'Salesperson'] as const
export type UserRole = (typeof USER_ROLES)[number]

export const ROLE_LABELS: Record<UserRole, string> = {
  Admin: 'Administrador',
  Warehouse: 'Depósito',
  Salesperson: 'Preventista',
}

export interface UserDto {
  id: string
  username: string
  fullName: string
  role: UserRole
  isActive: boolean
  lastLoginAt: string | null
  createdAt: string
}

export interface AuthResponse {
  accessToken: string
  accessTokenExpiresAt: string
  refreshToken: string
  refreshTokenExpiresAt: string
  user: UserDto
}

export interface UserListFilters {
  role?: UserRole
  isActive?: boolean
  search?: string
}

export interface CreateUserRequest {
  username: string
  fullName: string
  password: string
  role: UserRole
}

export interface UpdateUserRequest {
  fullName: string
  role: UserRole
}

export interface ChangePasswordRequest {
  currentPassword: string
  newPassword: string
}

// ------------------------------------------------------------------------------------------------
// Fase 3: catálogo, stock, clientes e ingresos
// ------------------------------------------------------------------------------------------------

export interface PagedResult<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export const STOCK_STATUSES = ['Ok', 'Low', 'Out'] as const
export type StockStatus = (typeof STOCK_STATUSES)[number]

export const STOCK_STATUS_LABELS: Record<StockStatus, string> = {
  Ok: 'Con stock',
  Low: 'Stock bajo',
  Out: 'Sin stock',
}

/** Stock como lo piensa la gente: bultos + unidades sueltas (baseUnits = total en unidades). */
export interface StockLevel {
  baseUnits: number
  bulks: number
  looseUnits: number
  status: StockStatus
}

export interface CategoryDto {
  id: string
  name: string
  isActive: boolean
  productCount: number
}

export interface SupplierDto {
  id: string
  name: string
  taxId: string | null
  phone: string | null
  isActive: boolean
}

export interface ProductDto {
  id: string
  code: string
  name: string
  brand: string | null
  categoryId: string | null
  categoryName: string | null
  preferredSupplierId: string | null
  preferredSupplierName: string | null
  presentationId: string
  presentationName: string
  unitsPerBulk: number
  /** Precio FINAL con IVA del bulto. */
  price: number
  barcode: string | null
  /** En bultos. 0 = sin alerta. */
  minStock: number
  stock: StockLevel
  isActive: boolean
  canChangeUnitsPerBulk: boolean
  rowVersion: number
  updatedAt: string | null
}

export interface ProductListFilters {
  search?: string
  categoryId?: string
  supplierId?: string
  isActive?: boolean
  stockStatus?: StockStatus
  page?: number
  pageSize?: number
}

export interface SaveProductRequest {
  code: string | null
  name: string
  brand: string | null
  categoryId: string | null
  preferredSupplierId: string | null
  barcode: string | null
  unitsPerBulk: number
  price: number
  minStock: number
  rowVersion?: number
}

export interface SalesCatalogItemDto {
  id: string
  code: string
  name: string
  brand: string | null
  categoryId: string | null
  categoryName: string | null
  presentationId: string
  presentationName: string
  unitsPerBulk: number
  price: number
  barcode: string | null
  stock: StockLevel
}

/** Catálogo completo para la caché offline del celular. generatedAt = hora del servidor. */
export interface SalesCatalogSnapshotDto {
  generatedAt: string
  items: SalesCatalogItemDto[]
}

export interface StockSummaryDto {
  ok: number
  low: number
  out: number
}

export type StockMovementType =
  | 'InitialLoad'
  | 'GoodsReceipt'
  | 'Sale'
  | 'OrderCancellation'
  | 'CustomerReturn'
  | 'ManualAdjustment'
  | 'StockCountAdjustment'

export const MOVEMENT_LABELS: Record<StockMovementType, string> = {
  InitialLoad: 'Carga inicial',
  GoodsReceipt: 'Ingreso de mercadería',
  Sale: 'Venta',
  OrderCancellation: 'Anulación de pedido',
  CustomerReturn: 'Devolución de cliente',
  ManualAdjustment: 'Ajuste manual',
  StockCountAdjustment: 'Corte de stock',
}

export interface StockMovementDto {
  id: string
  occurredAt: string
  type: StockMovementType
  /** Con signo, en unidades. */
  quantity: number
  balanceAfter: number
  reason: string | null
  referenceType: string
  referenceId: string | null
  userName: string
}

export interface CustomerDto {
  id: string
  code: string
  businessName: string
  salespersonId: string | null
  salespersonName: string | null
  isActive: boolean
  rowVersion: number
  createdAt: string
}

export interface CustomerListFilters {
  search?: string
  salespersonId?: string
  unassigned?: boolean
  isActive?: boolean
  page?: number
  pageSize?: number
}

export interface SaveCustomerRequest {
  businessName: string
  salespersonId: string | null
  rowVersion?: number
}

export interface SalespersonOption {
  id: string
  fullName: string
}

export const RECEIPT_STATUSES = ['Draft', 'Confirmed', 'Discarded'] as const
export type GoodsReceiptStatus = (typeof RECEIPT_STATUSES)[number]

export const RECEIPT_STATUS_LABELS: Record<GoodsReceiptStatus, string> = {
  Draft: 'Borrador',
  Confirmed: 'Confirmado',
  Discarded: 'Descartado',
}

export interface GoodsReceiptListItemDto {
  id: string
  status: GoodsReceiptStatus
  source: 'Manual' | 'InvoiceScan'
  supplierId: string | null
  supplierName: string | null
  supplierInvoiceNumber: string | null
  invoiceDate: string | null
  lineCount: number
  totalQuantity: number
  totalCost: number
  createdAt: string
  createdByName: string | null
  confirmedAt: string | null
  confirmedByName: string | null
}

export interface GoodsReceiptLineDto {
  id: string
  productId: string | null
  productCode: string | null
  productName: string | null
  rawDescription: string
  presentationId: string | null
  presentationName: string | null
  unitsPerPresentation: number | null
  quantity: number
  unitCost: number
  subtotal: number
  /** Código del artículo en la factura del proveedor (ingresos por foto). */
  supplierProductCode?: string | null
}

/** Renglón tal como lo leyó la IA de la factura. */
export interface ExtractedInvoiceLine {
  description: string
  supplierCode: string | null
  barcode: string | null
  quantity: number
  unitsPerPackage: number | null
  unitPrice: number | null
  discountPercent: number | null
  lineTotal: number | null
}

/** Lo que leyó la IA de la factura (Fase 7). */
export interface ExtractedInvoice {
  isInvoice: boolean
  supplierName: string | null
  supplierTaxId: string | null
  invoiceType: string | null
  invoiceNumber: string | null
  invoiceDate: string | null
  subtotal: number | null
  total: number | null
  lines: ExtractedInvoiceLine[]
  warnings: string[]
  model?: string | null
}

export interface GoodsReceiptDto {
  id: string
  status: GoodsReceiptStatus
  source: 'Manual' | 'InvoiceScan'
  supplierId: string | null
  supplierName: string | null
  supplierInvoiceNumber: string | null
  invoiceDate: string | null
  notes: string | null
  totalCost: number
  createdAt: string
  createdByName: string | null
  confirmedAt: string | null
  confirmedByName: string | null
  rowVersion: number
  lines: GoodsReceiptLineDto[]
  /** Solo ingresos por foto. */
  scan?: ExtractedInvoice | null
}

export interface GoodsReceiptListFilters {
  status?: GoodsReceiptStatus
  supplierId?: string
  search?: string
  page?: number
  pageSize?: number
}

export interface GoodsReceiptLineRequest {
  /** null = renglón leído de la factura que todavía no se asoció (solo borrador). */
  productId: string | null
  presentationId: string | null
  quantity: number
  unitCost: number
  /** Ingresos por foto: cómo lo llama la factura (con esto se aprende el matcheo al confirmar). */
  rawDescription?: string | null
  supplierProductCode?: string | null
}

export interface SaveGoodsReceiptRequest {
  supplierId: string | null
  supplierInvoiceNumber: string | null
  invoiceDate: string | null
  notes: string | null
  lines: GoodsReceiptLineRequest[]
  rowVersion?: number
}

// ------------------------------------------------------------------------------------------------
// Fase 4: pedidos y remitos
// ------------------------------------------------------------------------------------------------

export const PAYMENT_CONDITIONS = ['Cash', 'BankTransfer', 'CurrentAccount'] as const
export type PaymentCondition = (typeof PAYMENT_CONDITIONS)[number]

export const PAYMENT_CONDITION_LABELS: Record<PaymentCondition, string> = {
  Cash: 'Contado',
  BankTransfer: 'Transferencia',
  CurrentAccount: 'Cuenta corriente',
}

export const ORDER_STATUSES = ['Confirmed', 'Cancelled'] as const
export type OrderStatus = 'Pending' | (typeof ORDER_STATUSES)[number]

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  Pending: 'Pendiente',
  Confirmed: 'Confirmado',
  Cancelled: 'Anulado',
}

export type OrderSource = 'Online' | 'OfflineSync'

export interface OrderLineDto {
  id: string
  productId: string
  presentationId: string
  productCode: string
  productName: string
  presentationName: string
  unitsPerPresentation: number
  quantity: number
  unitPrice: number
  subtotal: number
}

/** Remito valorizado (comprobante interno NO fiscal). Datos del cliente = snapshot de la emisión. */
export interface DeliveryNoteDto {
  id: string
  /** "R 0001-00000042" */
  number: string
  pointOfSale: number
  sequenceNumber: number
  issuedAt: string
  customerCode: string
  customerName: string
  customerTaxId: string | null
  customerAddress: string | null
  salespersonName: string
  paymentCondition: PaymentCondition
  total: number
  isVoided: boolean
  voidedAt: string | null
  voidReason: string | null
}

export interface OrderDto {
  id: string
  status: OrderStatus
  source: OrderSource
  customerId: string
  customerCode: string
  customerName: string
  salespersonId: string
  salespersonName: string
  paymentCondition: PaymentCondition
  /** Hora del celular al armarlo. */
  orderedAt: string
  /** Hora del servidor al confirmarlo. */
  confirmedAt: string | null
  cancelledAt: string | null
  cancelledByName: string | null
  cancellationReason: string | null
  notes: string | null
  totalQuantity: number
  total: number
  deliveryNote: DeliveryNoteDto | null
  lines: OrderLineDto[]
}

export interface OrderListItemDto {
  id: string
  status: OrderStatus
  source: OrderSource
  orderedAt: string
  confirmedAt: string | null
  customerId: string
  customerCode: string
  customerName: string
  salespersonId: string
  salespersonName: string
  paymentCondition: PaymentCondition
  lineCount: number
  totalQuantity: number
  total: number
  deliveryNoteNumber: string | null
}

export interface OrderListFilters {
  /** yyyy-mm-dd (día de Argentina, inclusive) */
  from?: string
  to?: string
  salespersonId?: string
  customerId?: string
  status?: OrderStatus
  search?: string
  page?: number
  pageSize?: number
}

export interface PlaceOrderLineRequest {
  productId: string
  presentationId: string
  quantity: number
  /** Precio que vio el preventista: si el servidor tiene otro, vuelve como conflicto. */
  expectedUnitPrice: number
}

export interface PlaceOrderRequest {
  /** Lo genera el celular (UUID v7): reenviar el mismo pedido no lo duplica. */
  id: string
  customerId: string
  paymentCondition: PaymentCondition | null
  orderedAt: string
  notes: string | null
  takenOffline: boolean
  lines: PlaceOrderLineRequest[]
}

export type OrderConflictReason = 'product_unavailable' | 'price_changed' | 'insufficient_stock'

/** Un renglón que cambió desde que se armó el pedido (409 "order_conflict", extensión "issues"). */
export interface OrderConflictIssue {
  lineIndex: number
  productId: string
  presentationId: string
  productName: string
  reason: OrderConflictReason
  expectedUnitPrice: number | null
  currentUnitPrice: number | null
  requestedQuantity: number
  /** En la presentación del renglón (bultos). */
  availableQuantity: number | null
}

// ------------------------------------------------------------------------------------------------
// Fase 5: corte de stock y ajustes (cantidades en UNIDADES BASE)
// ------------------------------------------------------------------------------------------------

export type StockCountStatus = 'Open' | 'Closed' | 'Cancelled'

export const STOCK_COUNT_STATUS_LABELS: Record<StockCountStatus, string> = {
  Open: 'Abierto',
  Closed: 'Cerrado',
  Cancelled: 'Anulado',
}

export interface StockCountListItemDto {
  id: string
  status: StockCountStatus
  notes: string | null
  startedAt: string
  startedByName: string
  closedAt: string | null
  closedByName: string | null
  lineCount: number
  linesWithDifference: number
}

export interface StockCountLineDto {
  productId: string
  productCode: string
  productName: string
  unitsPerBulk: number
  price: number
  countedBaseUnits: number
  /** Stock del sistema en el momento en que se contó. */
  theoreticalBaseUnits: number
  /** Contado - sistema (negativo = faltante). */
  differenceBaseUnits: number
  differenceValue: number
  countedByName: string
  countedAt: string
}

export interface StockCountDto extends StockCountListItemDto {
  /** Faltantes valorizados (negativo). */
  missingValue: number
  /** Sobrantes valorizados (positivo). */
  surplusValue: number
  lines: StockCountLineDto[]
}

export const ADJUSTMENT_REASONS = ['breakage', 'expired', 'theft', 'loading_error', 'other'] as const
export type AdjustmentReason = (typeof ADJUSTMENT_REASONS)[number]

export const ADJUSTMENT_REASON_LABELS: Record<AdjustmentReason, string> = {
  breakage: 'Rotura',
  expired: 'Vencimiento',
  theft: 'Robo / faltante',
  loading_error: 'Error de carga',
  other: 'Otro',
}

export interface AdjustStockRequest {
  productId: string
  newBaseUnits: number
  /** Stock que se vio al abrir el ajuste: si cambió, el servidor responde 409 "stock_changed". */
  expectedCurrentBaseUnits: number
  reason: AdjustmentReason
  detail: string | null
}

// ------------------------------------------------------------------------------------------------
// Fase 6: impresión y PDF del remito
// ------------------------------------------------------------------------------------------------

/** Encabezado del remito (sección "Business" de la configuración de la API). */
export interface BusinessInfoDto {
  name: string
  legalName: string | null
  taxId: string | null
  taxCondition: string | null
  address: string | null
  phone: string | null
  email: string | null
  logoUrl: string | null
  footer: string | null
}

export type PrintFormat = 'a4' | 'ticket'
