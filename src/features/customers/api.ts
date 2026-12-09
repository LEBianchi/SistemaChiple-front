import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiRequest } from '@/api/http'
import type { CustomerDto, CustomerListFilters, PagedResult, SalespersonOption, SaveCustomerRequest } from '@/api/types'

export const customerKeys = {
  all: ['customers'] as const,
  list: (filters: CustomerListFilters) => [...customerKeys.all, 'list', filters] as const,
  salespeople: ['customers', 'salespeople'] as const,
}

export function useCustomers(filters: CustomerListFilters) {
  return useQuery({
    queryKey: customerKeys.list(filters),
    queryFn: ({ signal }) => apiRequest<PagedResult<CustomerDto>>('/api/customers', { query: { ...filters }, signal }),
    placeholderData: keepPreviousData,
  })
}

export function useSalespeople() {
  return useQuery({
    queryKey: customerKeys.salespeople,
    queryFn: ({ signal }) => apiRequest<SalespersonOption[]>('/api/customers/salespeople', { signal }),
    staleTime: 5 * 60_000,
  })
}

export function useSaveCustomer() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...body }: SaveCustomerRequest & { id?: string }) =>
      id
        ? apiRequest<CustomerDto>(`/api/customers/${id}`, { method: 'PUT', body })
        : apiRequest<CustomerDto>('/api/customers', { method: 'POST', body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: customerKeys.all }),
    meta: { silentError: true },
  })
}

export function useSetCustomerActive() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      apiRequest<void>(`/api/customers/${id}/${active ? 'activate' : 'deactivate'}`, { method: 'POST' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: customerKeys.all }),
  })
}
