import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiRequest } from '@/api/http'
import type { CustomerDto, SalesCatalogItemDto } from '@/api/types'

/** Búsqueda instantánea del preventista (nombre por palabras, código o EAN). */
export function useSalesCatalog(search: string, categoryId?: string) {
  return useQuery({
    queryKey: ['sales', 'catalog', search, categoryId],
    queryFn: ({ signal }) =>
      apiRequest<SalesCatalogItemDto[]>('/api/sales/catalog', { query: { search, categoryId, limit: 40 }, signal }),
    placeholderData: keepPreviousData,
    staleTime: 15_000, // el stock cambia: no lo dejamos viejo mucho tiempo
  })
}

export function useMyCustomers(search: string) {
  return useQuery({
    queryKey: ['sales', 'customers', search],
    queryFn: ({ signal }) => apiRequest<CustomerDto[]>('/api/sales/customers', { query: { search }, signal }),
    placeholderData: keepPreviousData,
  })
}
