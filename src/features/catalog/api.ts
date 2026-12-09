import { keepPreviousData, queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiRequest } from '@/api/http'
import type {
  CategoryDto,
  PagedResult,
  ProductDto,
  ProductListFilters,
  SaveProductRequest,
  SupplierDto,
} from '@/api/types'

export const catalogKeys = {
  products: ['products'] as const,
  productList: (filters: ProductListFilters) => [...catalogKeys.products, 'list', filters] as const,
  product: (id: string) => [...catalogKeys.products, 'detail', id] as const,
  brands: ['products', 'brands'] as const,
  categories: ['categories'] as const,
  suppliers: ['suppliers'] as const,
}

// ---------------- Productos ----------------

export const productListOptions = (filters: ProductListFilters) =>
  queryOptions({
    queryKey: catalogKeys.productList(filters),
    queryFn: ({ signal }) => apiRequest<PagedResult<ProductDto>>('/api/products', { query: { ...filters }, signal }),
  })

export function useProducts(filters: ProductListFilters, enabled = true) {
  return useQuery({ ...productListOptions(filters), placeholderData: keepPreviousData, enabled })
}

export function useBrands() {
  return useQuery({
    queryKey: catalogKeys.brands,
    queryFn: ({ signal }) => apiRequest<string[]>('/api/products/brands', { signal }),
    staleTime: 5 * 60_000,
  })
}

/** Productos, stock y resumen del semáforo dependen unos de otros: se invalidan juntos. */
export function useInvalidateCatalog() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: catalogKeys.products }),
      queryClient.invalidateQueries({ queryKey: ['stock'] }),
      queryClient.invalidateQueries({ queryKey: catalogKeys.categories }),
    ])
}

export function useSaveProduct() {
  const invalidate = useInvalidateCatalog()
  return useMutation({
    mutationFn: ({ id, ...body }: SaveProductRequest & { id?: string }) =>
      id
        ? apiRequest<ProductDto>(`/api/products/${id}`, { method: 'PUT', body })
        : apiRequest<ProductDto>('/api/products', { method: 'POST', body }),
    onSuccess: invalidate,
    meta: { silentError: true },
  })
}

export function useSetProductActive() {
  const invalidate = useInvalidateCatalog()
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      apiRequest<void>(`/api/products/${id}/${active ? 'activate' : 'deactivate'}`, { method: 'POST' }),
    onSuccess: invalidate,
  })
}

// ---------------- Categorías ----------------

export function useCategories(isActive?: boolean) {
  return useQuery({
    queryKey: [...catalogKeys.categories, { isActive }],
    queryFn: ({ signal }) => apiRequest<CategoryDto[]>('/api/categories', { query: { isActive }, signal }),
    staleTime: 60_000,
  })
}

export function useSaveCategory() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, name }: { id?: string; name: string }) =>
      id
        ? apiRequest<CategoryDto>(`/api/categories/${id}`, { method: 'PUT', body: { name } })
        : apiRequest<CategoryDto>('/api/categories', { method: 'POST', body: { name } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.categories }),
    meta: { silentError: true },
  })
}

export function useSetCategoryActive() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      apiRequest<void>(`/api/categories/${id}/${active ? 'activate' : 'deactivate'}`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.categories }),
  })
}

// ---------------- Proveedores ----------------

export function useSuppliers(filters: { isActive?: boolean; search?: string } = {}) {
  return useQuery({
    queryKey: [...catalogKeys.suppliers, filters],
    queryFn: ({ signal }) => apiRequest<SupplierDto[]>('/api/suppliers', { query: { ...filters }, signal }),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  })
}

export interface SaveSupplierRequest {
  name: string
  taxId: string | null
  phone: string | null
}

export function useSaveSupplier() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: SaveSupplierRequest & { id?: string }) =>
      id
        ? apiRequest<SupplierDto>(`/api/suppliers/${id}`, { method: 'PUT', body })
        : apiRequest<SupplierDto>('/api/suppliers', { method: 'POST', body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.suppliers }),
    meta: { silentError: true },
  })
}

export function useSetSupplierActive() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      apiRequest<void>(`/api/suppliers/${id}/${active ? 'activate' : 'deactivate'}`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: catalogKeys.suppliers }),
  })
}
