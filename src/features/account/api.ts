import { useMutation } from '@tanstack/react-query'
import { apiRequest } from '@/api/http'
import type { ChangePasswordRequest } from '@/api/types'

export function useChangePassword() {
  return useMutation({
    mutationFn: (body: ChangePasswordRequest) => apiRequest<void>('/api/auth/change-password', { method: 'POST', body }),
    meta: { silentError: true },
  })
}

export function useLogoutAll() {
  return useMutation({
    mutationFn: () => apiRequest<void>('/api/auth/logout-all', { method: 'POST' }),
  })
}
