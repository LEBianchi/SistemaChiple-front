import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import { isApiError } from '@/api/errors'

/**
 * Pasa los errores por campo del servidor (400 validation_error) al formulario.
 * Devuelve true si pudo asignar alguno (=> no hace falta un toast genérico).
 */
export function applyServerErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): boolean {
  if (!isApiError(error)) return false
  let applied = false
  for (const [key, messages] of Object.entries(error.fieldErrors)) {
    const field = fields.find((f) => f.toLowerCase() === key.toLowerCase())
    const message = messages[0]
    if (field && message) {
      setError(field, { type: 'server', message })
      applied = true
    }
  }
  return applied
}
