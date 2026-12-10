import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authEvents } from '@/auth/auth-events'
import { tokenStore } from '@/auth/token-store'
import { authResponse, http, HttpResponse, problem, server } from '@/test/server'
import { ApiError } from './errors'
import { apiRequest, login, logout } from './http'

/** Deja una sesión "vieja": access vencido + refresh guardado. */
async function givenExpiredSession(refresh = 'refresh-0') {
  tokenStore.setAccessToken('access-old', new Date(Date.now() - 1000).toISOString())
  await tokenStore.setRefreshToken(refresh)
}

describe('apiRequest', () => {
  beforeEach(() => vi.restoreAllMocks())

  it('adjunta el Bearer token', async () => {
    tokenStore.setAccessToken('access-1', new Date(Date.now() + 600_000).toISOString())
    server.use(http.get('/api/ping', ({ request }) => HttpResponse.json({ auth: request.headers.get('Authorization') })))

    const result = await apiRequest<{ auth: string }>('/api/ping')

    expect(result.auth).toBe('Bearer access-1')
  })

  it('si el access token está vencido, refresca ANTES y usa el nuevo', async () => {
    await givenExpiredSession()
    const refreshCalls = vi.fn()
    server.use(
      http.post('/api/auth/refresh', async ({ request }) => {
        refreshCalls(await request.json())
        return HttpResponse.json(authResponse('1'))
      }),
      http.get('/api/ping', ({ request }) => HttpResponse.json({ auth: request.headers.get('Authorization') })),
    )

    const result = await apiRequest<{ auth: string }>('/api/ping')

    expect(refreshCalls).toHaveBeenCalledWith({ refreshToken: 'refresh-0' })
    expect(result.auth).toBe('Bearer access-1')
    expect(await tokenStore.getRefreshToken()).toBe('refresh-1') // rotado
  })

  it('ante un 401 token_expired, refresca y reintenta una vez', async () => {
    tokenStore.setAccessToken('access-0', new Date(Date.now() + 600_000).toISOString())
    await tokenStore.setRefreshToken('refresh-0')
    let pingCalls = 0
    server.use(
      http.post('/api/auth/refresh', () => HttpResponse.json(authResponse('1'))),
      http.get('/api/ping', ({ request }) => {
        pingCalls++
        return request.headers.get('Authorization') === 'Bearer access-1'
          ? HttpResponse.json({ ok: true })
          : problem(401, 'token_expired')
      }),
    )

    await expect(apiRequest('/api/ping')).resolves.toEqual({ ok: true })
    expect(pingCalls).toBe(2)
  })

  it('10 requests en paralelo con token vencido => UN solo refresh', async () => {
    await givenExpiredSession()
    let refreshCalls = 0
    server.use(
      http.post('/api/auth/refresh', async () => {
        refreshCalls++
        await new Promise((r) => setTimeout(r, 30))
        return HttpResponse.json(authResponse(String(refreshCalls)))
      }),
      http.get('/api/ping', () => HttpResponse.json({ ok: true })),
    )

    await Promise.all(Array.from({ length: 10 }, () => apiRequest('/api/ping')))

    expect(refreshCalls).toBe(1)
  })

  it('si otra pestaña ya rotó el token (refresh_token_rotated), relee el guardado y reintenta', async () => {
    await givenExpiredSession('refresh-viejo')
    const seen: string[] = []
    server.use(
      http.post('/api/auth/refresh', async ({ request }) => {
        const { refreshToken } = (await request.json()) as { refreshToken: string }
        seen.push(refreshToken)
        if (refreshToken === 'refresh-viejo') {
          await tokenStore.setRefreshToken('refresh-de-otra-pestana') // simula la otra pestaña
          return problem(401, 'refresh_token_rotated')
        }
        return HttpResponse.json(authResponse('2'))
      }),
      http.get('/api/ping', () => HttpResponse.json({ ok: true })),
    )

    await expect(apiRequest('/api/ping')).resolves.toEqual({ ok: true })
    expect(seen).toEqual(['refresh-viejo', 'refresh-de-otra-pestana'])
  })

  it('sesión vencida (5 días sin entrar) => limpia todo y avisa session-ended', async () => {
    await givenExpiredSession()
    const events: string[] = []
    const unsubscribe = authEvents.subscribe((e) => e.type === 'session-ended' && events.push(e.reason))
    server.use(
      http.post('/api/auth/refresh', () => problem(401, 'session_expired')),
      http.get('/api/ping', () => problem(401, 'token_expired')),
    )

    await expect(apiRequest('/api/ping')).rejects.toBeInstanceOf(ApiError)

    expect(events).toEqual(['session_expired'])
    expect(await tokenStore.getRefreshToken()).toBeUndefined()
    unsubscribe()
  })

  it('sin red NO cierra la sesión', async () => {
    await givenExpiredSession()
    server.use(http.post('/api/auth/refresh', () => HttpResponse.error()))

    const error = await apiRequest('/api/ping').catch((e: unknown) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).isNetworkError).toBe(true)
    expect(await tokenStore.getRefreshToken()).toBe('refresh-0')
  })

  it('traduce ProblemDetails con errores por campo', async () => {
    tokenStore.setAccessToken('access-1', new Date(Date.now() + 600_000).toISOString())
    server.use(
      http.post('/api/users', () =>
        HttpResponse.json(
          { status: 400, code: 'validation_error', detail: 'Revisá los campos marcados.', errors: { password: ['Muy corta'] } },
          { status: 400 },
        ),
      ),
    )

    const error = (await apiRequest('/api/users', { method: 'POST', body: {} }).catch((e: unknown) => e)) as ApiError

    expect(error.status).toBe(400)
    expect(error.code).toBe('validation_error')
    expect(error.fieldErrors.password).toEqual(['Muy corta'])
  })
})

describe('login / logout', () => {
  it('login guarda refresh y usuario, y manda el nombre del dispositivo', async () => {
    let body: Record<string, unknown> = {}
    server.use(
      http.post('/api/auth/login', async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>
        return HttpResponse.json(authResponse('1'))
      }),
    )

    const auth = await login('preventa', 'Clave1234')

    expect(auth.user.username).toBe('preventa')
    expect(typeof body.deviceName).toBe('string')
    expect(await tokenStore.getRefreshToken()).toBe('refresh-1')
    expect(tokenStore.getAccessToken()).toBe('access-1')
  })

  it('logout limpia local aunque el servidor no responda', async () => {
    await tokenStore.setRefreshToken('refresh-1')
    server.use(http.post('/api/auth/logout', () => HttpResponse.error()))

    await logout()

    expect(await tokenStore.getRefreshToken()).toBeUndefined()
    expect(tokenStore.getAccessToken()).toBeNull()
  })
})

describe('respuestas que no son JSON', () => {
  it('/health de ASP.NET ("Healthy" en texto plano) no se toma como error', async () => {
    server.use(http.get('*/health', () => new HttpResponse('Healthy', { headers: { 'Content-Type': 'text/plain' } })))
    await expect(apiRequest<string>('/health', { auth: false })).resolves.toBe('Healthy')
  })
})
