import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiRequest } from '@/api/http'
import type { OrderDto, OrderListFilters, OrderListItemDto, PagedResult } from '@/api/types'

export const orderKeys = {
  all: ['orders'] as const,
  list: (filters: OrderListFilters) => ['orders', 'list', filters] as const,
  detail: (id: string) => ['orders', 'detail', id] as const,
  mine: (page: number) => ['sales', 'orders', 'list', page] as const,
  myDetail: (id: string) => ['sales', 'orders', 'detail', id] as const,
}

// ---------------- Back-office ----------------

export function useOrders(filters: OrderListFilters) {
  return useQuery({
    queryKey: orderKeys.list(filters),
    queryFn: ({ signal }) => apiRequest<PagedResult<OrderListItemDto>>('/api/orders', { query: { ...filters }, signal }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000, // los pedidos de la calle entran todo el día
  })
}

export function useOrder(id: string) {
  return useQuery({
    queryKey: orderKeys.detail(id),
    queryFn: ({ signal }) => apiRequest<OrderDto>(`/api/orders/${id}`, { signal }),
  })
}

/** Solo Admin: devuelve el stock y anula el remito. */
export function useCancelOrder() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiRequest<OrderDto>(`/api/orders/${id}/cancel`, { method: 'POST', body: { reason } }),
    onSuccess: (order) => {
      queryClient.setQueryData(orderKeys.detail(order.id), order)
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: orderKeys.all }),
        queryClient.invalidateQueries({ queryKey: ['products'] }),
        queryClient.invalidateQueries({ queryKey: ['stock'] }),
        queryClient.invalidateQueries({ queryKey: ['sales'] }),
      ])
    },
    meta: { silentError: true },
  })
}

// ---------------- Preventa ----------------

export function useMyOrders(page: number) {
  return useQuery({
    queryKey: orderKeys.mine(page),
    queryFn: ({ signal }) =>
      apiRequest<PagedResult<OrderListItemDto>>('/api/sales/orders', { query: { page, pageSize: 20 }, signal }),
    placeholderData: keepPreviousData,
  })
}

export function useMyOrder(id: string) {
  return useQuery({
    queryKey: orderKeys.myDetail(id),
    queryFn: ({ signal }) => apiRequest<OrderDto>(`/api/sales/orders/${id}`, { signal }),
  })
}
