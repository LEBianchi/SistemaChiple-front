import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiRequest } from '@/api/http'
import type { GoodsReceiptDto, GoodsReceiptListFilters, GoodsReceiptListItemDto, PagedResult, SaveGoodsReceiptRequest } from '@/api/types'
import { useInvalidateCatalog } from '@/features/catalog/api'

export const receiptKeys = {
  all: ['goods-receipts'] as const,
  list: (filters: GoodsReceiptListFilters) => [...receiptKeys.all, 'list', filters] as const,
  detail: (id: string) => [...receiptKeys.all, 'detail', id] as const,
}

export function useReceipts(filters: GoodsReceiptListFilters) {
  return useQuery({
    queryKey: receiptKeys.list(filters),
    queryFn: ({ signal }) => apiRequest<PagedResult<GoodsReceiptListItemDto>>('/api/goods-receipts', { query: { ...filters }, signal }),
    placeholderData: keepPreviousData,
  })
}

export function useReceipt(id: string | undefined) {
  return useQuery({
    queryKey: receiptKeys.detail(id ?? 'nuevo'),
    queryFn: ({ signal }) => apiRequest<GoodsReceiptDto>(`/api/goods-receipts/${id}`, { signal }),
    enabled: !!id,
    // Mientras se edita no queremos que un refetch pise lo que el usuario está cargando.
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  })
}

export function useSaveReceipt() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: SaveGoodsReceiptRequest & { id?: string }) =>
      id
        ? apiRequest<GoodsReceiptDto>(`/api/goods-receipts/${id}`, { method: 'PUT', body })
        : apiRequest<GoodsReceiptDto>('/api/goods-receipts', { method: 'POST', body }),
    onSuccess: (receipt) => {
      queryClient.setQueryData(receiptKeys.detail(receipt.id), receipt)
      return queryClient.invalidateQueries({ queryKey: [...receiptKeys.all, 'list'] })
    },
    meta: { silentError: true },
  })
}

/** Fase 7: manda las fotos/PDF de una factura, la IA la lee y vuelve el borrador armado. */
export function useScanInvoice() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ files, supplierId }: { files: File[]; supplierId: string | null }) => {
      const form = new FormData()
      for (const file of files) form.append('files', file, file.name)
      if (supplierId) form.append('supplierId', supplierId)
      return apiRequest<GoodsReceiptDto>('/api/goods-receipts/scan', { method: 'POST', body: form })
    },
    onSuccess: (receipt) => {
      queryClient.setQueryData(receiptKeys.detail(receipt.id), receipt)
      return queryClient.invalidateQueries({ queryKey: [...receiptKeys.all, 'list'] })
    },
    meta: { silentError: true },
  })
}

export function useConfirmReceipt() {
  const queryClient = useQueryClient()
  const invalidateCatalog = useInvalidateCatalog()
  return useMutation({
    mutationFn: ({ id, rowVersion }: { id: string; rowVersion: number }) =>
      apiRequest<GoodsReceiptDto>(`/api/goods-receipts/${id}/confirm`, { method: 'POST', body: { rowVersion } }),
    onSuccess: async (receipt) => {
      queryClient.setQueryData(receiptKeys.detail(receipt.id), receipt)
      await Promise.all([queryClient.invalidateQueries({ queryKey: [...receiptKeys.all, 'list'] }), invalidateCatalog()])
    },
  })
}

export function useDiscardReceipt() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiRequest<void>(`/api/goods-receipts/${id}/discard`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: receiptKeys.all }),
  })
}
