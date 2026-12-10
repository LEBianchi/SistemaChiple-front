import { HttpResponse, http } from 'msw'
import { setupServer } from 'msw/node'
import type { AuthResponse, UserDto } from '@/api/types'

export const testUser: UserDto = {
  id: '0193a000-0000-7000-8000-0000000000u1',
  username: 'preventa',
  fullName: 'Juan Pérez',
  role: 'Salesperson',
  isActive: true,
  lastLoginAt: null,
  createdAt: '2026-12-01T12:00:00Z',
}

export function authResponse(suffix: string, user: UserDto = testUser): AuthResponse {
  return {
    accessToken: `access-${suffix}`,
    accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    refreshToken: `refresh-${suffix}`,
    refreshTokenExpiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
    user,
  }
}

export const problem = (status: number, code: string, detail = code) =>
  HttpResponse.json({ status, code, detail, title: detail }, { status, headers: { 'Content-Type': 'application/problem+json' } })

/** Encabezado del remito por defecto en los tests. */
export const testBusiness = {
  name: 'Distribuidora Test', legalName: null, taxId: '30-71234567-8', taxCondition: null, address: 'Calle 123',
  phone: null, email: null, logoUrl: null, footer: 'Gracias por su compra.',
}

export const server = setupServer(http.get('/api/settings/business', () => HttpResponse.json(testBusiness)))
export { http, HttpResponse }
