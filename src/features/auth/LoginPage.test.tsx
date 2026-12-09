import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { UserDto } from '@/api/types'
import { tokenStore } from '@/auth/token-store'
import { renderApp } from '@/test/render-app'
import { authResponse, http, HttpResponse, problem, server, testUser } from '@/test/server'

const admin: UserDto = { ...testUser, id: 'admin-id', username: 'admin', fullName: 'Ana Admin', role: 'Admin' }

describe('Login y acceso por rol', () => {
  it('credenciales incorrectas: muestra el error y limpia la contraseña', async () => {
    server.use(http.post('/api/auth/login', () => problem(401, 'invalid_credentials', 'Usuario o contraseña incorrectos.')))
    const user = userEvent.setup()
    renderApp('/login')

    await user.type(await screen.findByLabelText('Usuario'), 'preventa')
    await user.type(screen.getByLabelText('Contraseña'), 'mala1234')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    expect(await screen.findByText('Usuario o contraseña incorrectos.')).toBeInTheDocument()
    expect(screen.getByLabelText('Contraseña')).toHaveValue('')
  })

  it('valida campos vacíos sin llamar a la API', async () => {
    const user = userEvent.setup()
    renderApp('/login')

    await user.click(await screen.findByRole('button', { name: 'Ingresar' }))

    expect(await screen.findByText('Ingresá tu usuario.')).toBeInTheDocument()
    expect(screen.getByText('Ingresá tu contraseña.')).toBeInTheDocument()
  })

  it('preventista: al ingresar va a la app de preventa', async () => {
    server.use(http.post('/api/auth/login', () => HttpResponse.json(authResponse('1'))))
    const user = userEvent.setup()
    const { router } = renderApp('/login')

    await user.type(await screen.findByLabelText('Usuario'), 'preventa')
    await user.type(screen.getByLabelText('Contraseña'), 'Clave1234')
    await user.click(screen.getByRole('button', { name: 'Ingresar' }))

    expect(await screen.findByText('¡Buenas, Juan!')).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/preventa')
  })

  it('sin sesión, una ruta protegida manda al login', async () => {
    const { router } = renderApp('/admin/usuarios')
    expect(await screen.findByRole('heading', { name: 'Ingresar' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/login')
  })

  it('con sesión guardada, la retoma al abrir la app (refresh)', async () => {
    await tokenStore.setRefreshToken('refresh-0')
    server.use(http.post('/api/auth/refresh', () => HttpResponse.json(authResponse('1'))))

    renderApp('/')

    expect(await screen.findByText('¡Buenas, Juan!')).toBeInTheDocument()
  })

  it('preventista que entra a Usuarios ve "Sin permiso"', async () => {
    await tokenStore.setRefreshToken('refresh-0')
    server.use(http.post('/api/auth/refresh', () => HttpResponse.json(authResponse('1'))))

    renderApp('/admin/usuarios')

    expect(await screen.findByRole('heading', { name: 'Sin permiso' })).toBeInTheDocument()
  })

  it('admin: ve el listado de usuarios', async () => {
    await tokenStore.setRefreshToken('refresh-0')
    server.use(
      http.post('/api/auth/refresh', () => HttpResponse.json(authResponse('1', admin))),
      http.get('/api/users', () => HttpResponse.json([admin, testUser])),
      http.get('/health', () => HttpResponse.json({ status: 'Healthy' })),
    )

    renderApp('/admin/usuarios')

    expect(await screen.findByRole('heading', { name: 'Usuarios' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByText('Juan Pérez').length).toBeGreaterThan(0))
  })
})
