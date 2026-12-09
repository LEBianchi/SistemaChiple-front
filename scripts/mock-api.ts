/**
 * API SIMULADA para desarrollar el front sin levantar el backend .NET.
 * Se activa con `npm run dev:mock` (vite --mode mock). Respeta el MISMO contrato que la API real:
 * rutas, DTOs, ProblemDetails y códigos de error (token_expired, refresh_token_rotated, etc.).
 *
 * Usuarios de prueba (contraseña "Clave1234" salvo admin):
 *   admin / Admin1234 (Admin) · deposito (Depósito) · preventa (Preventista)
 *
 * El access token del mock vence a los 60 s para poder probar el refresh automático.
 * Catálogo, stock, clientes e ingresos de ejemplo: scripts/mock-catalog.ts.
 */
import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import type { Plugin } from 'vite'
import { handleCatalog, type MockContext } from './mock-catalog.ts'

type Role = 'Admin' | 'Warehouse' | 'Salesperson'

interface MockUser {
  id: string
  username: string
  fullName: string
  role: Role
  isActive: boolean
  password: string
  lastLoginAt: string | null
  createdAt: string
}

interface MockRefresh {
  token: string
  userId: string
  familyId: string
  expiresAt: number
  revoked: boolean
}

const ACCESS_TTL_MS = 60_000
const REFRESH_TTL_MS = 5 * 24 * 60 * 60 * 1000

const now = () => new Date().toISOString()
const users: MockUser[] = [
  { id: randomUUID(), username: 'admin', fullName: 'Administrador', role: 'Admin', isActive: true, password: 'Admin1234', lastLoginAt: null, createdAt: now() },
  { id: randomUUID(), username: 'deposito', fullName: 'Ana Gómez', role: 'Warehouse', isActive: true, password: 'Clave1234', lastLoginAt: null, createdAt: now() },
  { id: randomUUID(), username: 'preventa', fullName: 'Juan Pérez', role: 'Salesperson', isActive: true, password: 'Clave1234', lastLoginAt: null, createdAt: now() },
  { id: randomUUID(), username: 'preventa2', fullName: 'Lucía Díaz', role: 'Salesperson', isActive: false, password: 'Clave1234', lastLoginAt: null, createdAt: now() },
]
const refreshTokens: MockRefresh[] = []
const accessTokens = new Map<string, { userId: string; familyId: string; expiresAt: number }>()

const toDto = ({ password: _password, ...u }: MockUser) => u

function send(res: ServerResponse, status: number, body?: unknown) {
  res.statusCode = status
  if (body === undefined) return res.end()
  res.setHeader('Content-Type', status >= 400 ? 'application/problem+json' : 'application/json')
  res.end(JSON.stringify(body))
}

function problem(res: ServerResponse, status: number, code: string, detail: string, errors?: Record<string, string[]>) {
  send(res, status, { status, title: detail, detail, code, traceId: randomUUID(), ...(errors ? { errors } : {}) })
}

async function readJson<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  const raw = Buffer.concat(chunks).toString('utf8')
  return (raw ? JSON.parse(raw) : {}) as T
}

function issueSession(user: MockUser, familyId: string = randomUUID()) {
  const access = `mock-access-${randomUUID()}`
  const refresh = `mock-refresh-${randomUUID()}`
  accessTokens.set(access, { userId: user.id, familyId, expiresAt: Date.now() + ACCESS_TTL_MS })
  refreshTokens.push({ token: refresh, userId: user.id, familyId, expiresAt: Date.now() + REFRESH_TTL_MS, revoked: false })
  return {
    accessToken: access,
    accessTokenExpiresAt: new Date(Date.now() + ACCESS_TTL_MS).toISOString(),
    refreshToken: refresh,
    refreshTokenExpiresAt: new Date(Date.now() + REFRESH_TTL_MS).toISOString(),
    user: toDto(user),
  }
}

function authenticate(req: IncomingMessage, res: ServerResponse) {
  const header = req.headers.authorization ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : ''
  const session = accessTokens.get(token)
  if (!session) { problem(res, 401, 'unauthenticated', 'Tenés que iniciar sesión.'); return null }
  if (session.expiresAt < Date.now()) { problem(res, 401, 'token_expired', 'El access token venció.'); return null }
  const user = users.find((u) => u.id === session.userId)
  if (!user || !user.isActive) { problem(res, 401, 'unauthenticated', 'Usuario inactivo.'); return null }
  return { user, familyId: session.familyId }
}

function validateNewUser(body: Partial<MockUser>, requirePassword: boolean) {
  const errors: Record<string, string[]> = {}
  if (requirePassword) {
    if (!body.username || !/^[a-zA-Z0-9._-]{3,50}$/.test(body.username)) errors.username = ['El usuario debe tener entre 3 y 50 caracteres (letras, números, . _ -).']
    if (!body.password || body.password.length < 8 || !/[a-zA-Z]/.test(body.password) || !/\d/.test(body.password))
      errors.password = ['La contraseña debe tener entre 8 y 128 caracteres, al menos una letra y un número.']
  }
  if (!body.fullName?.trim()) errors.fullName = ["'Full Name' must not be empty."]
  return errors
}

const mockContext: MockContext = { send, problem, readJson, users: () => users }

async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://mock')
  const path = url.pathname
  const method = req.method ?? 'GET'
  await new Promise((r) => setTimeout(r, 250)) // latencia realista

  if (path === '/health') { send(res, 200, { status: 'Healthy (mock)' }); return true }

  // ---------- AUTH ----------
  if (path === '/api/auth/login' && method === 'POST') {
    const body = await readJson<{ username?: string; password?: string }>(req)
    if (!body.username || !body.password)
      { problem(res, 400, 'validation_error', 'Revisá los campos marcados.', { username: body.username ? [] : ['Obligatorio'], password: body.password ? [] : ['Obligatorio'] }); return true }
    const user = users.find((u) => u.username === body.username!.trim().toLowerCase())
    if (!user || user.password !== body.password || !user.isActive)
      { problem(res, 401, 'invalid_credentials', 'Usuario o contraseña incorrectos.'); return true }
    user.lastLoginAt = now()
    send(res, 200, issueSession(user)); return true
  }

  if (path === '/api/auth/refresh' && method === 'POST') {
    const { refreshToken } = await readJson<{ refreshToken?: string }>(req)
    const current = refreshTokens.find((t) => t.token === refreshToken)
    if (!current) { problem(res, 401, 'invalid_refresh_token', 'Sesión inválida. Ingresá de nuevo.'); return true }
    if (current.revoked) { problem(res, 401, 'session_revoked', 'La sesión fue cerrada. Ingresá de nuevo.'); return true }
    if (current.expiresAt < Date.now()) { problem(res, 401, 'session_expired', 'La sesión venció por inactividad.'); return true }
    const user = users.find((u) => u.id === current.userId)
    if (!user?.isActive) { problem(res, 401, 'user_inactive', 'El usuario está inactivo.'); return true }
    current.revoked = true
    send(res, 200, issueSession(user, current.familyId)); return true
  }

  if (path === '/api/auth/logout' && method === 'POST') {
    const { refreshToken } = await readJson<{ refreshToken?: string }>(req)
    const t = refreshTokens.find((x) => x.token === refreshToken)
    if (t) t.revoked = true
    send(res, 204); return true
  }

  if (!path.startsWith('/api/')) return false
  const auth = authenticate(req, res)
  if (!auth) return true

  if (path === '/api/auth/me' && method === 'GET') { send(res, 200, toDto(auth.user)); return true }

  if (path === '/api/auth/logout-all' && method === 'POST') {
    refreshTokens.filter((t) => t.userId === auth.user.id).forEach((t) => (t.revoked = true))
    send(res, 204); return true
  }

  if (path === '/api/auth/change-password' && method === 'POST') {
    const body = await readJson<{ currentPassword?: string; newPassword?: string }>(req)
    if (body.currentPassword !== auth.user.password) { problem(res, 422, 'invalid_current_password', 'La contraseña actual no es correcta.'); return true }
    const errors = validateNewUser({ username: auth.user.username, password: body.newPassword, fullName: auth.user.fullName }, true)
    if (errors.password) { problem(res, 400, 'validation_error', 'Revisá los campos marcados.', { newPassword: errors.password }); return true }
    auth.user.password = body.newPassword!
    refreshTokens.filter((t) => t.userId === auth.user.id && t.familyId !== auth.familyId).forEach((t) => (t.revoked = true))
    send(res, 204); return true
  }

  // ---------- FASE 3: catálogo, stock, clientes, ingresos y preventa ----------
  if (await handleCatalog(mockContext, req, res, url, auth.user)) return true

  // ---------- USERS (solo Admin) ----------
  if (path.startsWith('/api/users')) {
    if (auth.user.role !== 'Admin') { problem(res, 403, 'forbidden', 'Tu rol no tiene acceso a esta operación.'); return true }

    if (path === '/api/users' && method === 'GET') {
      const role = url.searchParams.get('role')
      const isActive = url.searchParams.get('isActive')
      const search = url.searchParams.get('search')?.toLowerCase()
      const list = users
        .filter((u) => !role || u.role === role)
        .filter((u) => isActive === null || String(u.isActive) === isActive)
        .filter((u) => !search || u.username.includes(search) || u.fullName.toLowerCase().includes(search))
        .sort((a, b) => a.fullName.localeCompare(b.fullName))
      send(res, 200, list.map(toDto)); return true
    }

    if (path === '/api/users' && method === 'POST') {
      const body = await readJson<Partial<MockUser>>(req)
      const errors = validateNewUser(body, true)
      if (Object.keys(errors).length) { problem(res, 400, 'validation_error', 'Revisá los campos marcados.', errors); return true }
      const username = body.username!.toLowerCase()
      if (users.some((u) => u.username === username)) { problem(res, 409, 'username_taken', `El usuario '${username}' ya existe.`); return true }
      const user: MockUser = { id: randomUUID(), username, fullName: body.fullName!.trim(), role: body.role as Role, isActive: true, password: body.password!, lastLoginAt: null, createdAt: now() }
      users.push(user)
      send(res, 201, toDto(user)); return true
    }

    const match = path.match(/^\/api\/users\/([^/]+)(?:\/(activate|deactivate|reset-password))?$/)
    const target = match ? users.find((u) => u.id === match[1]) : undefined
    if (!target) { problem(res, 404, 'not_found', 'No se encontró el usuario.'); return true }
    const action = match?.[2]

    if (!action && method === 'GET') { send(res, 200, toDto(target)); return true }
    if (!action && method === 'PUT') {
      const body = await readJson<{ fullName?: string; role?: Role }>(req)
      if (target.id === auth.user.id && body.role !== target.role) { problem(res, 422, 'cannot_change_own_role', 'No podés cambiar tu propio rol.'); return true }
      target.fullName = body.fullName?.trim() || target.fullName
      target.role = body.role ?? target.role
      send(res, 200, toDto(target)); return true
    }
    if (action === 'activate' && method === 'POST') { target.isActive = true; send(res, 204); return true }
    if (action === 'deactivate' && method === 'POST') {
      if (target.id === auth.user.id) { problem(res, 422, 'cannot_deactivate_self', 'No podés desactivar tu propio usuario.'); return true }
      target.isActive = false
      refreshTokens.filter((t) => t.userId === target.id).forEach((t) => (t.revoked = true))
      send(res, 204); return true
    }
    if (action === 'reset-password' && method === 'POST') {
      const body = await readJson<{ newPassword?: string }>(req)
      const errors = validateNewUser({ username: target.username, password: body.newPassword, fullName: target.fullName }, true)
      if (errors.password) { problem(res, 400, 'validation_error', 'Revisá los campos marcados.', { newPassword: errors.password }); return true }
      target.password = body.newPassword!
      send(res, 204); return true
    }
  }

  problem(res, 404, 'not_found', `Ruta no simulada: ${method} ${path}`)
  return true
}

export function mockApiPlugin(): Plugin {
  return {
    name: 'chiple-mock-api',
    configureServer(server) {
      server.config.logger.info('\n  [mock] API simulada activa (admin / Admin1234 · preventa / Clave1234)\n')
      server.middlewares.use((req, res, next) => {
        handle(req, res)
          .then((handled) => { if (!handled) next() })
          .catch((err: unknown) => { console.error(err); problem(res, 500, 'internal_error', 'Error en el mock') })
      })
    },
  }
}
