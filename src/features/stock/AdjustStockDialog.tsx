import { useState } from 'react'
import { EqualIcon, MinusIcon, PlusIcon } from 'lucide-react'
import { toast } from 'sonner'
import { getErrorMessage, isApiError } from '@/api/errors'
import { ADJUSTMENT_REASON_LABELS, ADJUSTMENT_REASONS, type AdjustmentReason, type ProductDto } from '@/api/types'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { useAdjustStock } from './api'
import { BulkQuantityInput } from './BulkQuantityInput'
import { emptyQuantity, formatDifference, formatUnits, toBaseUnits, type BulkQuantity } from './stock-format'

type Mode = 'remove' | 'add' | 'set'

const MODES: { value: Mode; label: string; icon: typeof MinusIcon }[] = [
  { value: 'remove', label: 'Quitar', icon: MinusIcon },
  { value: 'add', label: 'Agregar', icon: PlusIcon },
  { value: 'set', label: 'Dejar en', icon: EqualIcon },
]

/** Ajuste manual de stock (solo Admin): rotura, vencimiento, robo, error de carga… */
export function AdjustStockDialog({ product, onClose }: { product: ProductDto | null; onClose: () => void }) {
  return (
    <Dialog open={product !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">{product && <AdjustForm key={product.id} product={product} onClose={onClose} />}</DialogContent>
    </Dialog>
  )
}

function AdjustForm({ product, onClose }: { product: ProductDto; onClose: () => void }) {
  const current = product.stock.baseUnits
  const units = product.unitsPerBulk
  const [mode, setMode] = useState<Mode>('remove')
  const [quantity, setQuantity] = useState<BulkQuantity>(emptyQuantity)
  const [reason, setReason] = useState<AdjustmentReason | ''>('')
  const [detail, setDetail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const adjust = useAdjustStock()

  const amount = toBaseUnits(quantity, units)
  const target = amount === null ? null : mode === 'set' ? amount : mode === 'add' ? current + amount : current - amount
  const invalidTarget = target !== null && target < 0
  const canSubmit = target !== null && !invalidTarget && target !== current && reason !== '' && (reason !== 'other' || detail.trim() !== '')

  async function submit() {
    if (!canSubmit) return
    try {
      await adjust.mutateAsync({
        productId: product.id,
        newBaseUnits: target,
        expectedCurrentBaseUnits: current,
        reason,
        detail: detail.trim() || null,
      })
      toast.success(`Stock de ${product.name} ajustado: ${formatUnits(target, units)}.`)
      onClose()
    } catch (e) {
      // Se vendió algo con el diálogo abierto: hay que volver a mirar el stock.
      setError(
        isApiError(e) && e.code === 'stock_changed'
          ? `${getErrorMessage(e)} Cerrá y volvé a abrir el ajuste.`
          : getErrorMessage(e),
      )
    }
  }

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <DialogHeader>
        <DialogTitle>Ajustar stock</DialogTitle>
        <DialogDescription>
          {product.name} · {product.code}. Hoy hay <strong>{formatUnits(current, units)}</strong> (bulto x {units}).
        </DialogDescription>
      </DialogHeader>

      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Tipo de ajuste">
        {MODES.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            onClick={() => setMode(value)}
            className={cn(
              'flex h-10 items-center justify-center gap-1 rounded-lg border text-sm font-medium transition-colors',
              mode === value ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-accent',
            )}
          >
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>

      <div className="grid gap-2">
        <BulkQuantityInput value={quantity} onChange={(v) => (setQuantity(v), setError(null))} unitsPerBulk={units} label={product.name} invalid={invalidTarget} />
        {target !== null && (
          <p className={cn('text-sm', invalidTarget ? 'text-destructive' : 'text-muted-foreground')} aria-live="polite">
            {invalidTarget
              ? 'No podés quitar más de lo que hay.'
              : `Queda en ${formatUnits(target, units)} (${formatDifference(target - current, units)}).`}
          </p>
        )}
      </div>

      <Field label="Motivo" htmlFor="adjust-reason">
        <Select value={reason} onValueChange={(v) => (setReason(v as AdjustmentReason), setError(null))}>
          <SelectTrigger id="adjust-reason" aria-label="Motivo">
            <SelectValue placeholder="Elegí el motivo" />
          </SelectTrigger>
          <SelectContent>
            {ADJUSTMENT_REASONS.map((r) => (
              <SelectItem key={r} value={r}>
                {ADJUSTMENT_REASON_LABELS[r]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>

      <Field label={reason === 'other' ? 'Detalle (obligatorio)' : 'Detalle'} htmlFor="adjust-detail" hint="Queda en el kardex del producto.">
        <Textarea id="adjust-detail" value={detail} maxLength={200} rows={2} onChange={(e) => setDetail(e.target.value)} placeholder="Ej: se cayó un bulto en la descarga" />
      </Field>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" disabled={!canSubmit || adjust.isPending}>
          {adjust.isPending ? 'Ajustando…' : 'Ajustar stock'}
        </Button>
      </DialogFooter>
    </form>
  )
}
