import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiRequest } from '@/api/http'
import type { AdjustStockRequest, PagedResult, ProductDto, StockMovementDto, StockSummaryDto } from '@/api/types'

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

/** Ajuste manual (solo Admin). Devuelve el producto con el stock nuevo. */
export function useAdjustStock() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (request: AdjustStockRequest) =>
      apiRequest<ProductDto>('/api/stock/adjustments', { method: 'POST', body: request }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['products'] }),
        queryClient.invalidateQueries({ queryKey: ['stock'] }),
        queryClient.invalidateQueries({ queryKey: ['sales'] }),
      ]),
    meta: { silentError: true },
  })
}
