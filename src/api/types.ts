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
  categoryName: string | null
  presentationId: string
  presentationName: string
  unitsPerBulk: number
  price: number
  barcode: string | null
  stock: StockLevel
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
}

export interface GoodsReceiptListFilters {
  status?: GoodsReceiptStatus
  supplierId?: string
  search?: string
  page?: number
  pageSize?: number
}

export interface SaveGoodsReceiptRequest {
  supplierId: string | null
  supplierInvoiceNumber: string | null
  invoiceDate: string | null
  notes: string | null
  lines: { productId: string; presentationId: string | null; quantity: number; unitCost: number }[]
  rowVersion?: number
}
