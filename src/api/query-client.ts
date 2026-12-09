import { MutationCache, QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { getErrorMessage, isApiError } from './errors'

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Reintentar solo lo que tiene sentido: red caída o error del server. Un 4xx no se arregla solo.
        retry: (failureCount, error) =>
          failureCount < 2 && (!isApiError(error) || error.isNetworkError || error.status >= 500),
        refetchOnWindowFocus: true,
      },
      mutations: { retry: false },
    },
    mutationCache: new MutationCache({
      // Toast de error global. Los formularios que muestran errores por campo lo desactivan
      // con meta: { silentError: true }.
      onError: (error, _variables, _context, mutation) => {
        if (mutation.meta?.silentError) return
        if (isApiError(error) && error.status === 401) return // lo maneja la sesión
        toast.error(getErrorMessage(error))
      },
    }),
  })
}

declare module '@tanstack/react-query' {
  interface Register {
    mutationMeta: { silentError?: boolean }
  }
}
