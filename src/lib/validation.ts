import { z } from 'zod'

// Mismas reglas que el backend (Chiple.Application/Common/ValidationExtensions.cs).
export const passwordSchema = z
  .string()
  .min(1, 'La contraseña es obligatoria.')
  .refine((v) => v.length >= 8 && v.length <= 128 && /\p{L}/u.test(v) && /\d/.test(v), {
    message: 'Mínimo 8 caracteres, con al menos una letra y un número.',
  })

export const usernameSchema = z
  .string()
  .trim()
  .min(3, 'El usuario debe tener entre 3 y 50 caracteres.')
  .max(50, 'El usuario debe tener entre 3 y 50 caracteres.')
  .regex(/^[a-zA-Z0-9._-]+$/, 'Solo letras, números, punto, guion y guion bajo (sin espacios).')

export const fullNameSchema = z.string().trim().min(1, 'El nombre es obligatorio.').max(120, 'Máximo 120 caracteres.')

/** Mismo algoritmo que el backend (Chiple.Application/Common/Barcode.cs): EAN-8, UPC-A, EAN-13 o DUN-14. */
export function isValidGs1(value: string): boolean {
  if (!/^\d+$/.test(value) || ![8, 12, 13, 14].includes(value.length)) return false
  let sum = 0
  for (let i = value.length - 2; i >= 0; i--) {
    const digit = Number(value[i])
    sum += (value.length - 2 - i) % 2 === 0 ? digit * 3 : digit
  }
  return (10 - (sum % 10)) % 10 === Number(value[value.length - 1])
}

export const normalizeBarcode = (value: string) => value.replace(/[\s-]/g, '')

/** Número desde un input (acepta coma decimal: "18.500,50" o "18500,5"). NaN si no es número. */
export function parseDecimal(value: string): number {
  const trimmed = value.trim()
  if (!trimmed) return NaN
  const normalized = trimmed.includes(',') ? trimmed.replace(/\./g, '').replace(',', '.') : trimmed
  return Number(normalized)
}
