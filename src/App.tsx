import { useState } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { RouterProvider } from 'react-router'
import { createQueryClient } from '@/api/query-client'
import { AuthProvider } from '@/auth/AuthProvider'
import { PwaUpdatePrompt } from '@/components/layout/PwaUpdatePrompt'
import { Toaster } from '@/components/ui/sonner'
import { router } from '@/router'

export default function App() {
  const [queryClient] = useState(createQueryClient)

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
      <Toaster />
      <PwaUpdatePrompt />
      {/* Solo en DEV y en pantallas grandes (en el celular taparía la navegación). */}
      {import.meta.env.DEV && window.innerWidth >= 1024 && <ReactQueryDevtools buttonPosition="bottom-right" />}
    </QueryClientProvider>
  )
}
