/** ProblemDetails que devuelve la API (RFC 9457) + extensiones de Chiple. */
export interface ProblemDetails {
  status?: number
  title?: string
  detail?: string
  code?: string
  traceId?: string
  errors?: Record<string, string[]>
  [extension: string]: unknown
}

/** Códigos 401 que significan "la sesión terminó: volver al login". */
export const SESSION_ENDED_CODES = new Set([
  'session_expired',
  'session_revoked',
  'invalid_refresh_token',
  'user_inactive',
])

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fieldErrors: Record<string, string[]>
  readonly traceId?: string
  readonly problem: ProblemDetails

  constructor(status: number, problem: ProblemDetails) {
    super(problem.detail ?? problem.title ?? `Error ${status}`)
    this.name = 'ApiError'
    this.status = status
    this.code = problem.code ?? (status === 0 ? 'network_error' : `http_${status}`)
    this.fieldErrors = problem.errors ?? {}
    this.traceId = problem.traceId
    this.problem = problem
  }

  static network(): ApiError {
    return new ApiError(0, {
      code: 'network_error',
      detail: 'No hay conexión con el servidor. Revisá tu señal e intentá de nuevo.',
    })
  }

  get isNetworkError() {
    return this.status === 0
  }
}

export const isApiError = (error: unknown): error is ApiError => error instanceof ApiError

/** Mensaje listo para mostrar al usuario, sea cual sea el error. */
export function getErrorMessage(error: unknown): string {
  if (isApiError(error)) {
    if (error.status === 429) return 'Demasiados intentos. Esperá un minuto y probá de nuevo.'
    if (error.status >= 500) return 'Ocurrió un error en el servidor. Si sigue pasando, avisá al administrador.'
    return error.message
  }
  if (error instanceof Error) return error.message
  return 'Ocurrió un error inesperado.'
}
