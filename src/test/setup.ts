import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, beforeEach } from 'vitest'
import { tokenStore } from '@/auth/token-store'
import { resetOfflineCache } from '@/features/sales/offline/offline-cache'
import { orderQueue } from '@/features/sales/offline/order-queue'
import { server } from './server'

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
beforeEach(async () => {
  await Promise.all([tokenStore.clear(), orderQueue.reset(), resetOfflineCache()])
})
afterEach(() => {
  cleanup()
  server.resetHandlers()
})
afterAll(() => server.close())
