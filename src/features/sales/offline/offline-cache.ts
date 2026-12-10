import { useQuery } from '@tanstack/react-query'
import { clear, createStore, del, get, set } from 'idb-keyval'
import { isApiError } from '@/api/errors'
import { apiRequest } from '@/api/http'
import type { BusinessInfoDto, CategoryDto, CustomerDto, OrderDto, SalesCatalogItemDto, SalesCatalogSnapshotDto } from '@/api/types'

/**
 * Caché OFFLINE del preventista (IndexedDB). Patrón "red primero, caché si no hay señal":
 * - Con señal: se pide a la API, se guarda la copia y se usa lo fresco.
 * - Sin señal (o el server caído): se usa la última copia guardada, avisando de cuándo es.
 * El servidor siempre tiene la última palabra: al enviar el pedido se revalida precio y stock.
 */
const cacheDb = createStore('chiple-offline', 'cache')

export interface Cached<T> {
  data: T
  /** Cuándo se guardó la copia (ISO). */
  savedAt: string
  /** true si NO se pudo actualizar y se está mostrando la copia guardada. */
  fromCache: boolean
}

/** Errores que se arreglan con señal: ahí conviene usar la copia guardada. */
const isConnectivityError = (error: unknown) =>
  !isApiError(error) || error.isNetworkError || error.status >= 500 || error.status === 429

export async function fetchWithOfflineFallback<T>(key: string, fetcher: () => Promise<T>): Promise<Cached<T>> {
  try {
    const data = await fetcher()
    const savedAt = new Date().toISOString()
    await set(key, { data, savedAt }, cacheDb)
    return { data, savedAt, fromCache: false }
  } catch (error) {
    if (isConnectivityError(error)) {
      const cached = await get<{ data: T; savedAt: string }>(key, cacheDb)
      if (cached) return { ...cached, fromCache: true }
    }
    throw error
  }
}

export const offlineKeys = {
  business: ['settings', 'business'] as const,
  order: (id: string) => ['sales', 'orders', 'detail', id] as const,
  catalog: ['sales', 'offline', 'catalog'] as const,
  customers: (userId: string) => ['sales', 'offline', 'customers', userId] as const,
  categories: ['sales', 'offline', 'categories'] as const,
}

// networkMode "always": TanStack NO pausa la consulta sin señal, así cae en la copia guardada.
const offlineQueryDefaults = { networkMode: 'always', retry: false, staleTime: 2 * 60_000 } as const

/** Catálogo completo de productos activos (precio + stock). */
export function useOfflineCatalog() {
  return useQuery({
    ...offlineQueryDefaults,
    queryKey: offlineKeys.catalog,
    queryFn: ({ signal }) =>
      fetchWithOfflineFallback('catalog', () => apiRequest<SalesCatalogSnapshotDto>('/api/sales/catalog/snapshot', { signal })),
    refetchInterval: 5 * 60_000,
  })
}

/** Cartera del usuario (el Admin ve todas). Se guarda por usuario: en un celular compartido no se mezclan. */
export function useOfflineCustomers(userId: string | undefined) {
  return useQuery({
    ...offlineQueryDefaults,
    queryKey: offlineKeys.customers(userId ?? ''),
    queryFn: ({ signal }) =>
      fetchWithOfflineFallback(`customers:${userId}`, () => apiRequest<CustomerDto[]>('/api/sales/customers', { signal })),
    enabled: !!userId,
  })
}

export function useOfflineCategories() {
  return useQuery({
    ...offlineQueryDefaults,
    queryKey: offlineKeys.categories,
    queryFn: ({ signal }) =>
      fetchWithOfflineFallback('categories', () => apiRequest<CategoryDto[]>('/api/categories', { query: { isActive: true }, signal })),
    staleTime: 10 * 60_000,
  })
}

/** Datos de la distribuidora para el encabezado del remito (se guardan para imprimir sin señal). */
export const DEFAULT_BUSINESS: BusinessInfoDto = {
  name: 'Distribuidora', legalName: null, taxId: null, taxCondition: null, address: null,
  phone: null, email: null, logoUrl: null, footer: null,
}

export function useBusinessInfo() {
  return useQuery({
    ...offlineQueryDefaults,
    queryKey: offlineKeys.business,
    queryFn: ({ signal }) =>
      fetchWithOfflineFallback('business', () => apiRequest<BusinessInfoDto>('/api/settings/business', { signal })),
    staleTime: 30 * 60_000,
    select: (cached) => cached.data,
  })
}

/**
 * Remito de un pedido propio. Queda guardado en el celular: se puede reimprimir o mandar por WhatsApp
 * en el kiosco aunque no haya señal.
 */
export function useCachedOrder(id: string) {
  return useQuery({
    ...offlineQueryDefaults,
    queryKey: offlineKeys.order(id),
    queryFn: ({ signal }) => fetchWithOfflineFallback(`order:${id}`, () => apiRequest<OrderDto>(`/api/sales/orders/${id}`, { signal })),
    staleTime: 30_000,
  })
}

/** Guarda el remito recién confirmado (lo llama la sincronización de la cola). */
export const cacheOrder = (order: OrderDto) => set(`order:${order.id}`, { data: order, savedAt: new Date().toISOString() }, cacheDb)

// ------------------------------------------------------------------------------------------------
// Búsqueda local (mismo criterio que la API, pero sin señal y sin esperar)
// ------------------------------------------------------------------------------------------------

/** minúsculas y sin acentos: "Guaymallén" => "guaymallen". */
export const normalizeText = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/**
 * - 8+ dígitos (escáner / EAN): match exacto por código de barras o código interno.
 * - Si no: cada palabra tiene que aparecer en el nombre, la marca o el código ("alf choc").
 * Si el texto es un código exacto, ese va primero.
 */
export function filterCatalog(
  items: SalesCatalogItemDto[],
  search: string,
  categoryId?: string,
  limit = 50,
): SalesCatalogItemDto[] {
  const raw = search.trim().replace(/[\s-]/g, '')
  if (/^\d{8,}$/.test(raw)) return items.filter((p) => p.barcode === raw || p.code === raw).slice(0, limit)

  const terms = normalizeText(search).split(/\s+/).filter(Boolean)
  const exact = search.trim().toUpperCase()
  return items
    .filter((p) => !categoryId || p.categoryId === categoryId)
    .filter((p) => {
      if (terms.length === 0) return true
      const haystack = normalizeText(`${p.name} ${p.brand ?? ''} ${p.code}`)
      return terms.every((t) => haystack.includes(t))
    })
    .sort((a, b) => Number(b.code === exact) - Number(a.code === exact) || a.name.localeCompare(b.name, 'es'))
    .slice(0, limit)
}

export function filterCustomers(customers: CustomerDto[], search: string): CustomerDto[] {
  const terms = normalizeText(search).split(/\s+/).filter(Boolean)
  return customers.filter((c) => {
    const haystack = normalizeText(`${c.businessName} ${c.code}`)
    return terms.every((t) => haystack.includes(t))
  })
}

// ------------------------------------------------------------------------------------------------
// Borrador del pedido en curso (sobrevive a cerrar la app o quedarse sin batería)
// ------------------------------------------------------------------------------------------------

export const draftStore = {
  get: <T,>(key: string) => get<T>(`draft:${key}`, cacheDb),
  set: <T,>(key: string, value: T) => set(`draft:${key}`, value, cacheDb),
  clear: (key: string) => del(`draft:${key}`, cacheDb),
}

/** Solo para tests: borra catálogo, cartera y borradores guardados. */
export const resetOfflineCache = () => clear(cacheDb)
