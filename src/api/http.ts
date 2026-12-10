import { authEvents, type SessionEndReason } from '@/auth/auth-events'
import { tokenStore } from '@/auth/token-store'
import { sleep } from '@/lib/utils'
import { ApiError, SESSION_ENDED_CODES, isApiError, type ProblemDetails } from './errors'
import type { AuthResponse } from './types'

/** En DEV vacío (proxy de Vite). En prod: VITE_API_URL (ej. https://chiple-api.azurewebsites.net). */
const API_BASE_URL = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

type QueryValue = string | number | boolean | null | undefined

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  query?: Record<string, QueryValue>
  signal?: AbortSignal
  /** false para login/refresh/logout: no adjunta token ni intenta refrescar. */
  auth?: boolean
}

function buildUrl(path: string, query?: Record<string, QueryValue>): string {
  const base = API_BASE_URL || window.location.origin
  const url = new URL(path, base)
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
  }
  return url.toString()
}

async function readProblem(response: Response): Promise<ProblemDetails> {
  try {
    const text = await response.text()
    return text ? (JSON.parse(text) as ProblemDetails) : { status: response.status }
  } catch {
    return { status: response.status, detail: response.statusText }
  }
}

async function send<T>(path: string, options: RequestOptions): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  // FormData (archivos): el navegador arma el Content-Type multipart con su boundary.
  const isForm = typeof FormData !== 'undefined' && options.body instanceof FormData
  if (options.body !== undefined && !isForm) headers['Content-Type'] = 'application/json'

  const token = options.auth === false ? null : tokenStore.getAccessToken()
  if (token) headers.Authorization = `Bearer ${token}`

  let response: Response
  try {
    response = await fetch(buildUrl(path, options.query), {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : isForm ? (options.body as FormData) : JSON.stringify(options.body),
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw ApiError.network()
  }

  if (!response.ok) throw new ApiError(response.status, await readProblem(response))
  if (response.status === 204) return undefined as T
  const text = await response.text()
  if (!text) return undefined as T
  // Algunas respuestas no son JSON (ej. /health de ASP.NET devuelve "Healthy" en texto plano).
  const isJson = response.headers.get('Content-Type')?.includes('json') ?? true
  return (isJson ? JSON.parse(text) : text) as T
}

// ----------------------------------------------------------------------------------------------
// Sesión
// ----------------------------------------------------------------------------------------------

async function applyAuthResponse(auth: AuthResponse) {
  tokenStore.setAccessToken(auth.accessToken, auth.accessTokenExpiresAt)
  await Promise.all([tokenStore.setRefreshToken(auth.refreshToken), tokenStore.setCachedUser(auth.user)])
  authEvents.emit({ type: 'user-updated', user: auth.user })
}

export async function endSession(reason: SessionEndReason) {
  await tokenStore.clear()
  authEvents.emit({ type: 'session-ended', reason }, { broadcast: true })
}

const sessionEndedError = () =>
  new ApiError(401, { code: 'session_ended', detail: 'La sesión terminó. Ingresá de nuevo.' })

let refreshInFlight: Promise<boolean> | null = null

/**
 * Renueva la sesión con el refresh token. Garantías:
 * - UNA sola llamada aunque 10 requests reciban 401 a la vez (promesa compartida).
 * - Entre pestañas: Web Locks serializa los refresh; si otra pestaña ya rotó el token
 *   (code "refresh_token_rotated"), se relee el nuevo de IndexedDB y se reintenta.
 * - Si la sesión terminó (vencida/revocada) => endSession() y devuelve false.
 * - Si no hay red o el server falla => tira el error SIN cerrar la sesión.
 */
export function refreshSession(): Promise<boolean> {
  refreshInFlight ??= runExclusive(doRefresh).finally(() => {
    refreshInFlight = null
  })
  return refreshInFlight
}

function runExclusive<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  return locks ? locks.request('chiple-auth-refresh', fn) : fn()
}

async function doRefresh(): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const refreshToken = await tokenStore.getRefreshToken()
    if (!refreshToken) {
      await endSession('no_session')
      return false
    }

    try {
      const auth = await send<AuthResponse>('/api/auth/refresh', { method: 'POST', body: { refreshToken }, auth: false })
      await applyAuthResponse(auth)
      return true
    } catch (error) {
      if (isApiError(error) && error.code === 'refresh_token_rotated') {
        await sleep(250 * (attempt + 1)) // otra pestaña lo acaba de renovar: releemos y reintentamos
        continue
      }
      if (isApiError(error) && error.status === 401) {
        const reason = SESSION_ENDED_CODES.has(error.code) ? (error.code as SessionEndReason) : 'session_revoked'
        await endSession(reason)
        return false
      }
      throw error
    }
  }
  await endSession('session_revoked')
  return false
}

/**
 * Request a la API con sesión. Si el access token está por vencer lo renueva ANTES,
 * y si igual recibe 401 renueva y reintenta UNA vez.
 */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (options.auth === false) return send<T>(path, options)

  if (tokenStore.isAccessTokenStale() && (await tokenStore.getRefreshToken())) {
    if (!(await refreshSession())) throw sessionEndedError()
  }

  try {
    return await send<T>(path, options)
  } catch (error) {
    if (!isApiError(error) || error.status !== 401) throw error
    if (!(await tokenStore.getRefreshToken())) throw error // no hay sesión que renovar
    if (!(await refreshSession())) throw error
    return send<T>(path, options)
  }
}

// ----------------------------------------------------------------------------------------------
// Login / logout
// ----------------------------------------------------------------------------------------------

/** Ej: "Android · Chrome". Se guarda con la sesión para poder identificar dispositivos. */
export function describeDevice(userAgent = navigator.userAgent): string {
  const os = /Android/i.test(userAgent) ? 'Android'
    : /iPhone|iPad|iPod/i.test(userAgent) ? 'iOS'
    : /Windows/i.test(userAgent) ? 'Windows'
    : /Mac OS X/i.test(userAgent) ? 'macOS'
    : /Linux/i.test(userAgent) ? 'Linux' : 'Otro'
  const browser = /Edg\//.test(userAgent) ? 'Edge'
    : /OPR\//.test(userAgent) ? 'Opera'
    : /Chrome\//.test(userAgent) ? 'Chrome'
    : /Firefox\//.test(userAgent) ? 'Firefox'
    : /Safari\//.test(userAgent) ? 'Safari' : 'Navegador'
  return `${os} · ${browser}`
}

export async function login(username: string, password: string): Promise<AuthResponse> {
  const auth = await send<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: { username, password, deviceName: describeDevice() },
    auth: false,
  })
  await applyAuthResponse(auth)
  return auth
}

/** Cierra sesión local al instante y avisa al server en segundo plano (no bloquea sin señal). */
export async function logout(): Promise<void> {
  const refreshToken = await tokenStore.getRefreshToken()
  await endSession('logout')
  if (refreshToken) {
    send('/api/auth/logout', { method: 'POST', body: { refreshToken }, auth: false }).catch(() => undefined)
  }
}
