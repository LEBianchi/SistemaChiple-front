import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiRequest } from '@/api/http'
import type { PagedResult, StockCountDto, StockCountLineDto, StockCountListItemDto, StockCountStatus } from '@/api/types'

export const countKeys = {
  all: ['stock-counts'] as const,
  list: (status: StockCountStatus | undefined, page: number) => ['stock-counts', 'list', status, page] as const,
  detail: (id: string) => ['stock-counts', 'detail', id] as const,
}

export function useStockCounts(status: StockCountStatus | undefined, page = 1) {
  return useQuery({
    queryKey: countKeys.list(status, page),
    queryFn: ({ signal }) =>
      apiRequest<PagedResult<StockCountListItemDto>>('/api/stock-counts', { query: { status, page, pageSize: 20 }, signal }),
    placeholderData: keepPreviousData,
  })
}

export function useStockCount(id: string) {
  return useQuery({
    queryKey: countKeys.detail(id),
    queryFn: ({ signal }) => apiRequest<StockCountDto>(`/api/stock-counts/${id}`, { signal }),
  })
}

export function useStartStockCount() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (notes: string | null) => apiRequest<StockCountDto>('/api/stock-counts', { method: 'POST', body: { notes } }),
    onSuccess: (count) => {
      queryClient.setQueryData(countKeys.detail(count.id), count)
      return queryClient.invalidateQueries({ queryKey: countKeys.all })
    },
    meta: { silentError: true },
  })
}

/** Recalcula los totales del corte en la caché cuando cambia un renglón (sin volver a pedir todo). */
function withLine(count: StockCountDto, line: StockCountLineDto | null, productId: string): StockCountDto {
  const lines = count.lines.filter((l) => l.productId !== productId)
  if (line) lines.push(line)
  lines.sort((a, b) => a.productName.localeCompare(b.productName, 'es'))
  return {
    ...count,
    lines,
    lineCount: lines.length,
    linesWithDifference: lines.filter((l) => l.differenceBaseUnits !== 0).length,
    missingValue: lines.filter((l) => l.differenceValue < 0).reduce((a, l) => a + l.differenceValue, 0),
    surplusValue: lines.filter((l) => l.differenceValue > 0).reduce((a, l) => a + l.differenceValue, 0),
  }
}

export function useRegisterCount(countId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ productId, countedBaseUnits }: { productId: string; countedBaseUnits: number }) =>
      apiRequest<StockCountLineDto>(`/api/stock-counts/${countId}/lines/${productId}`, { method: 'PUT', body: { countedBaseUnits } }),
    onSuccess: (line) =>
      queryClient.setQueryData<StockCountDto>(countKeys.detail(countId), (c) => c && withLine(c, line, line.productId)),
    meta: { silentError: true },
  })
}

export function useRemoveCount(countId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (productId: string) =>
      apiRequest<void>(`/api/stock-counts/${countId}/lines/${productId}`, { method: 'DELETE' }).then(() => productId),
    onSuccess: (productId) =>
      queryClient.setQueryData<StockCountDto>(countKeys.detail(countId), (c) => c && withLine(c, null, productId)),
  })
}

/** Cerrar (ajusta el stock) o anular. */
export function useFinishStockCount(countId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (action: 'close' | 'cancel') =>
      apiRequest<StockCountDto>(`/api/stock-counts/${countId}/${action}`, { method: 'POST' }),
    onSuccess: (count) => {
      queryClient.setQueryData(countKeys.detail(countId), count)
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: countKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['products'] }),
        queryClient.invalidateQueries({ queryKey: ['stock'] }),
      ])
    },
    meta: { silentError: true },
  })
}
