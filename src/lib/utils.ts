import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const dateTimeFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short', timeStyle: 'short' })

export function formatDateTime(value: string | null | undefined): string {
  return value ? dateTimeFormat.format(new Date(value)) : '—'
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

const moneyFormat = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2 })
const numberFormat = new Intl.NumberFormat('es-AR')
const dateFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'short' })

/** $ 18.500,00 */
export function formatMoney(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : moneyFormat.format(value)
}

export const formatNumber = (value: number) => numberFormat.format(value)

/** "2026-12-07" (DateOnly) o ISO => 7/12/26. Las fechas sin hora se leen como locales (sin corrimiento por zona). */
export function formatDate(value: string | null | undefined): string {
  if (!value) return '—'
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00`) : new Date(value)
  return dateFormat.format(date)
}

/** "12 bultos + 3 u." / "1 bulto" / "Sin stock". */
export function formatBulks(bulks: number, looseUnits = 0): string {
  const main = `${formatNumber(bulks)} ${bulks === 1 ? 'bulto' : 'bultos'}`
  return looseUnits > 0 ? `${main} + ${formatNumber(looseUnits)} u.` : main
}

/** Hoy en formato yyyy-mm-dd LOCAL (para inputs type=date). */
export function todayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** "30500012345" => "30-50001234-5". */
export const formatCuit = (taxId: string) => (taxId.length === 11 ? `${taxId.slice(0, 2)}-${taxId.slice(2, 10)}-${taxId.slice(10)}` : taxId)
