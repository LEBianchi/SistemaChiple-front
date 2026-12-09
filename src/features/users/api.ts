import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiRequest } from '@/api/http'
import type { CreateUserRequest, UpdateUserRequest, UserDto, UserListFilters } from '@/api/types'

export const userKeys = {
  all: ['users'] as const,
  list: (filters: UserListFilters) => [...userKeys.all, 'list', filters] as const,
}

export function useUsers(filters: UserListFilters) {
  return useQuery({
    queryKey: userKeys.list(filters),
    queryFn: ({ signal }) => apiRequest<UserDto[]>('/api/users', { query: { ...filters }, signal }),
    placeholderData: keepPreviousData, // al filtrar no parpadea la tabla
  })
}

function useInvalidateUsers() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: userKeys.all })
}

export function useCreateUser() {
  const invalidate = useInvalidateUsers()
  return useMutation({
    mutationFn: (body: CreateUserRequest) => apiRequest<UserDto>('/api/users', { method: 'POST', body }),
    onSuccess: invalidate,
    meta: { silentError: true },
  })
}

export function useUpdateUser() {
  const invalidate = useInvalidateUsers()
  return useMutation({
    mutationFn: ({ id, ...body }: UpdateUserRequest & { id: string }) => apiRequest<UserDto>(`/api/users/${id}`, { method: 'PUT', body }),
    onSuccess: invalidate,
    meta: { silentError: true },
  })
}

export function useSetUserActive() {
  const invalidate = useInvalidateUsers()
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      apiRequest<void>(`/api/users/${id}/${active ? 'activate' : 'deactivate'}`, { method: 'POST' }),
    onSuccess: invalidate,
  })
}

export function useResetPassword() {
  return useMutation({
    mutationFn: ({ id, newPassword }: { id: string; newPassword: string }) =>
      apiRequest<void>(`/api/users/${id}/reset-password`, { method: 'POST', body: { newPassword } }),
    meta: { silentError: true },
  })
}
