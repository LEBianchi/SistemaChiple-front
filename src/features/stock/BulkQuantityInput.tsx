import { forwardRef, type KeyboardEvent } from 'react'
import { cn } from '@/lib/utils'
import type { BulkQuantity } from './stock-format'

interface Props {
  value: BulkQuantity
  onChange: (value: BulkQuantity) => void
  unitsPerBulk: number
  /** Nombre del producto (para los aria-label). */
  label: string
  onEnter?: () => void
  disabled?: boolean
  invalid?: boolean
  className?: string
}

/**
 * Cantidad como la cuenta la gente en el depósito: bultos cerrados + unidades sueltas.
 * Si el bulto trae 1 sola unidad no se muestra "sueltas".
 */
export const BulkQuantityInput = forwardRef<HTMLInputElement, Props>(function BulkQuantityInput(
  { value, onChange, unitsPerBulk, label, onEnter, disabled, invalid, className },
  ref,
) {
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      onEnter?.()
    }
  }
  const input =
    'h-10 w-20 rounded-md border bg-card px-2 text-right tabular-nums outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/40 aria-invalid:border-destructive disabled:opacity-50'

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <label className="flex items-center gap-1 text-xs text-muted-foreground">
        <input
          ref={ref}
          type="number"
          inputMode="numeric"
          min={0}
          value={value.bulks}
          onChange={(e) => onChange({ ...value, bulks: e.target.value })}
          onKeyDown={onKeyDown}
          onFocus={(e) => e.target.select()}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-label={`Bultos de ${label}`}
          className={input}
        />
        bultos
      </label>
      {unitsPerBulk > 1 && (
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          +
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={unitsPerBulk - 1}
            value={value.loose}
            onChange={(e) => onChange({ ...value, loose: e.target.value })}
            onKeyDown={onKeyDown}
            onFocus={(e) => e.target.select()}
            disabled={disabled}
            aria-invalid={invalid || undefined}
            aria-label={`Unidades sueltas de ${label}`}
            className={cn(input, 'w-16')}
          />
          u.
        </label>
      )}
    </div>
  )
})
