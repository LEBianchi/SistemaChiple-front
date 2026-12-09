import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiRequest } from '@/api/http'
import type { PagedResult, StockMovementDto, StockSummaryDto } from '@/api/types'

export function useStockSummary() {
  return useQuery({
    queryKey: ['stock', 'summary'],
    queryFn: ({ signal }) => apiRequest<StockSummaryDto>('/api/stock/summary', { signal }),
  })
}

export function useMovements(productId: string | null, page: number) {
  return useQuery({
    queryKey: ['stock', 'movements', productId, page],
    queryFn: ({ signal }) =>
      apiRequest<PagedResult<StockMovementDto>>(`/api/products/${productId}/movements`, { query: { page, pageSize: 20 }, signal }),
    enabled: productId !== null,
    placeholderData: keepPreviousData,
  })
}
