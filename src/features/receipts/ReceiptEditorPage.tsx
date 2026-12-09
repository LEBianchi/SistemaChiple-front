import { useMemo, useState } from 'react'
import { ArrowLeftIcon, CheckCircle2Icon, Loader2Icon, PackagePlusIcon, SaveIcon, Trash2Icon, XIcon } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { getErrorMessage, isApiError } from '@/api/errors'
import { RECEIPT_STATUS_LABELS, type GoodsReceiptDto, type ProductDto, type SaveGoodsReceiptRequest } from '@/api/types'
import { ErrorCard, LoadingCard } from '@/components/layout/PageStates'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useSuppliers } from '@/features/catalog/api'
import { parseDecimal } from '@/lib/validation'
import { cn, formatDate, formatDateTime, formatMoney, formatNumber, todayIso } from '@/lib/utils'
import { useConfirmReceipt, useDiscardReceipt, useReceipt, useSaveReceipt } from './api'
import { ProductPicker } from './ProductPicker'

const NONE = 'none'

interface Line {
  key: string
  productId: string
  presentationId: string | null
  code: string
  name: string
  unitsPerBulk: number
  quantity: string
  unitCost: string
}

interface Header {
  supplierId: string
  invoiceNumber: string
  invoiceDate: string
  notes: string
}

const emptyHeader = (): Header => ({ supplierId: NONE, invoiceNumber: '', invoiceDate: todayIso(), notes: '' })

function fromReceipt(r: GoodsReceiptDto): { header: Header; lines: Line[] } {
  return {
    header: {
      supplierId: r.supplierId ?? NONE,
      invoiceNumber: r.supplierInvoiceNumber ?? '',
      invoiceDate: r.invoiceDate ?? '',
      notes: r.notes ?? '',
    },
    lines: r.lines.map((l) => ({
      key: l.id,
      productId: l.productId ?? '',
      presentationId: l.presentationId,
      code: l.productCode ?? '',
      name: l.productName ?? l.rawDescription,
      unitsPerBulk: l.unitsPerPresentation ?? 1,
      quantity: String(l.quantity),
      unitCost: l.unitCost ? String(l.unitCost).replace('.', ',') : '',
    })),
  }
}

const qty = (l: Line) => (/^\d+$/.test(l.quantity.trim()) ? Number(l.quantity) : NaN)
const cost = (l: Line) => (l.unitCost.trim() === '' ? 0 : parseDecimal(l.unitCost))

/** Alta/edición de un ingreso manual. Si ya está confirmado o descartado, se muestra en solo lectura. */
export function ReceiptEditorPage() {
  const { id } = useParams()
  const receipt = useReceipt(id)

  if (id && receipt.isPending) return <LoadingCard rows={6} />
  if (id && receipt.isError)
    return <ErrorCard message={isApiError(receipt.error) && receipt.error.status === 404 ? 'Ese ingreso no existe.' : 'No se pudo cargar el ingreso.'} onRetry={() => void receipt.refetch()} />

  // key: al pasar de "nuevo" al ingreso guardado (u otro) el editor arranca de cero con esos datos.
  return <ReceiptEditor key={id ?? 'nuevo'} id={id} receipt={receipt.data} />
}

function ReceiptEditor({ id, receipt: r }: { id: string | undefined; receipt: GoodsReceiptDto | undefined }) {
  const navigate = useNavigate()
  const suppliers = useSuppliers()
  const save = useSaveReceipt()
  const confirm = useConfirmReceipt()
  const discard = useDiscardReceipt()

  // Estado local inicializado UNA vez desde el servidor: después manda lo que tipea el usuario.
  const [header, setHeader] = useState<Header>(() => (r ? fromReceipt(r).header : emptyHeader()))
  const [lines, setLines] = useState<Line[]>(() => (r ? fromReceipt(r).lines : []))
  const [confirming, setConfirming] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})

  const readOnly = !!r && r.status !== 'Draft'
  const busy = save.isPending || confirm.isPending || discard.isPending

  const totals = useMemo(() => {
    let bulks = 0
    let money = 0
    for (const l of lines) {
      const q = qty(l)
      const c = cost(l)
      if (Number.isFinite(q)) bulks += q
      if (Number.isFinite(q) && Number.isFinite(c)) money += q * c
    }
    return { bulks, money, products: new Set(lines.map((l) => l.productId)).size }
  }, [lines])

  const addProduct = (p: ProductDto) => {
    setLines((current) => {
      // Si ya está en el ingreso, suma 1 bulto en vez de duplicar el renglón (escanear dos veces = 2 bultos).
      const existing = current.find((l) => l.productId === p.id)
      if (existing) {
        toast.info(`${p.name}: ${(qty(existing) || 0) + 1} bultos.`)
        return current.map((l) => (l === existing ? { ...l, quantity: String((qty(l) || 0) + 1) } : l))
      }
      return [
        ...current,
        { key: crypto.randomUUID(), productId: p.id, presentationId: p.presentationId, code: p.code, name: p.name, unitsPerBulk: p.unitsPerBulk, quantity: '1', unitCost: '' },
      ]
    })
  }

  const updateLine = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))

  /** Valida en el cliente (mismas reglas que el backend) y arma el request. */
  const buildRequest = (): SaveGoodsReceiptRequest | null => {
    const next: Record<string, string> = {}
    lines.forEach((l) => {
      const q = qty(l)
      if (!Number.isFinite(q) || q < 1 || q > 100_000) next[`${l.key}.quantity`] = 'Cantidad entera de 1 a 100.000.'
      const c = cost(l)
      if (!Number.isFinite(c) || c < 0) next[`${l.key}.unitCost`] = 'Costo inválido.'
    })
    if (header.invoiceNumber.length > 40) next.invoiceNumber = 'Máximo 40 caracteres.'
    if (header.invoiceDate && header.invoiceDate > todayIso()) next.invoiceDate = 'No puede ser una fecha futura.'
    setErrors(next)
    if (Object.keys(next).length > 0) {
      toast.error('Revisá los campos marcados.')
      return null
    }
    return {
      supplierId: header.supplierId === NONE ? null : header.supplierId,
      supplierInvoiceNumber: header.invoiceNumber.trim() || null,
      invoiceDate: header.invoiceDate || null,
      notes: header.notes.trim() || null,
      lines: lines.map((l) => ({ productId: l.productId, presentationId: l.presentationId, quantity: qty(l), unitCost: cost(l) })),
      rowVersion: r?.rowVersion,
    }
  }

  const handleError = (error: unknown) => {
    if (isApiError(error) && error.code === 'duplicate_supplier_invoice') setErrors((e) => ({ ...e, invoiceNumber: error.message }))
    toast.error(getErrorMessage(error))
  }

  const saveDraft = async ({ goToSaved = true } = {}): Promise<GoodsReceiptDto | null> => {
    const body = buildRequest()
    if (!body) return null
    try {
      const saved = await save.mutateAsync({ id, ...body })
      if (!id && goToSaved) navigate(`/admin/ingresos/${saved.id}`, { replace: true })
      return saved
    } catch (error) {
      handleError(error)
      return null
    }
  }

  const onSave = async () => {
    if (await saveDraft()) toast.success('Borrador guardado. El stock todavía no se movió.')
  }

  const onConfirm = async () => {
    setConfirming(false)
    const saved = await saveDraft({ goToSaved: false }) // primero se guarda lo último que se tipeó
    if (!saved) return
    try {
      await confirm.mutateAsync({ id: saved.id, rowVersion: saved.rowVersion })
      toast.success(`Ingreso confirmado: entraron ${formatNumber(totals.bulks)} bultos al stock.`)
      navigate('/admin/ingresos')
    } catch {
      // el toast global ya mostró el error
    }
  }

  const onDiscard = async () => {
    setDiscarding(false)
    if (!id) return navigate('/admin/ingresos')
    await discard.mutateAsync(id)
    toast.success('Borrador descartado.')
    navigate('/admin/ingresos')
  }

  const supplierOptions = (suppliers.data ?? []).filter((s) => s.isActive || s.id === r?.supplierId)

  return (
    <div className="grid gap-6 pb-24 lg:pb-0">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="icon" asChild aria-label="Volver a ingresos">
          <Link to="/admin/ingresos">
            <ArrowLeftIcon className="size-5" />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-bold">
            {id ? 'Ingreso de mercadería' : 'Nuevo ingreso'}
            {r && <Badge variant={r.status === 'Confirmed' ? 'success' : r.status === 'Draft' ? 'warning' : 'secondary'}>{RECEIPT_STATUS_LABELS[r.status]}</Badge>}
          </h1>
          <p className="text-sm text-muted-foreground">
            {r?.status === 'Confirmed'
              ? `Confirmado por ${r.confirmedByName ?? '—'} el ${formatDateTime(r.confirmedAt)}.`
              : r?.status === 'Discarded'
                ? 'Descartado: no movió stock.'
                : 'Mientras sea borrador NO mueve stock. El stock entra al confirmar.'}
          </p>
        </div>
      </div>

      <Card>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <Field label="Proveedor" htmlFor="supplier">
            <Select value={header.supplierId} onValueChange={(v) => setHeader((h) => ({ ...h, supplierId: v }))} disabled={readOnly}>
              <SelectTrigger id="supplier">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Sin proveedor (carga inicial / otro)</SelectItem>
                {supplierOptions.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field label="N° de factura / remito" htmlFor="invoiceNumber" error={errors.invoiceNumber}>
            <Input id="invoiceNumber" value={header.invoiceNumber} disabled={readOnly} placeholder="A-0001-00001234" aria-invalid={!!errors.invoiceNumber} onChange={(e) => setHeader((h) => ({ ...h, invoiceNumber: e.target.value }))} />
          </Field>
          <Field label="Fecha de la factura" htmlFor="invoiceDate" error={errors.invoiceDate}>
            <Input id="invoiceDate" type="date" max={todayIso()} value={header.invoiceDate} disabled={readOnly} aria-invalid={!!errors.invoiceDate} onChange={(e) => setHeader((h) => ({ ...h, invoiceDate: e.target.value }))} />
          </Field>
          <Field label="Notas" htmlFor="notes" className="sm:col-span-3">
            <Textarea id="notes" rows={2} maxLength={500} value={header.notes} disabled={readOnly} onChange={(e) => setHeader((h) => ({ ...h, notes: e.target.value }))} />
          </Field>
        </CardContent>
      </Card>

      <Card className="gap-4">
        <CardContent className="grid gap-4">
          {!readOnly && <ProductPicker onPick={addProduct} autoFocus={!id} />}

          {lines.length === 0 ? (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-center text-muted-foreground">
              <PackagePlusIcon className="size-8" />
              Escaneá o buscá productos para agregarlos. Escanear dos veces el mismo suma un bulto.
            </div>
          ) : (
            <div className="grid gap-2">
              <div className="hidden grid-cols-[1fr_110px_150px_130px_40px] gap-3 px-2 text-xs font-medium text-muted-foreground md:grid">
                <span>Producto</span>
                <span>Bultos</span>
                <span>Costo x bulto (opcional)</span>
                <span className="text-right">Subtotal</span>
                <span />
              </div>
              {lines.map((l) => {
                const q = qty(l)
                const c = cost(l)
                const subtotal = Number.isFinite(q) && Number.isFinite(c) ? q * c : null
                return (
                  <div key={l.key} className="grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-2 rounded-lg border p-2 md:grid-cols-[1fr_110px_150px_130px_40px] md:items-center">
                    <div className="min-w-0 self-center">
                      <div className="truncate font-medium">{l.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {l.code} · bulto x {l.unitsPerBulk}
                        {Number.isFinite(q) && ` = ${formatNumber(q * l.unitsPerBulk)} u.`}
                      </div>
                    </div>
                    {!readOnly ? (
                      <Button variant="ghost" size="icon" className="md:order-last" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={`Quitar ${l.name}`}>
                        <Trash2Icon className="text-destructive" />
                      </Button>
                    ) : (
                      <span className="md:order-last" />
                    )}
                    <div className="col-span-2 grid grid-cols-2 gap-2 md:contents">
                      <div>
                        <Input
                          inputMode="numeric"
                          aria-label={`Bultos de ${l.name}`}
                          value={l.quantity}
                          disabled={readOnly}
                          aria-invalid={!!errors[`${l.key}.quantity`]}
                          onChange={(e) => updateLine(l.key, { quantity: e.target.value })}
                        />
                        {errors[`${l.key}.quantity`] && <p className="mt-1 text-xs text-destructive">{errors[`${l.key}.quantity`]}</p>}
                      </div>
                      <div className="relative">
                        <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground">$</span>
                        <Input
                          inputMode="decimal"
                          className="pl-7"
                          aria-label={`Costo por bulto de ${l.name}`}
                          placeholder="0"
                          value={l.unitCost}
                          disabled={readOnly}
                          aria-invalid={!!errors[`${l.key}.unitCost`]}
                          onChange={(e) => updateLine(l.key, { unitCost: e.target.value })}
                        />
                      </div>
                    </div>
                    <span className="col-span-2 text-right text-sm tabular-nums text-muted-foreground md:col-span-1 md:text-base md:text-foreground">
                      {subtotal !== null ? formatMoney(subtotal) : '—'}
                    </span>
                  </div>
                )
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-1 border-t pt-3 text-sm">
            <span>
              <strong className="tabular-nums">{formatNumber(totals.products)}</strong> productos
            </span>
            <span>
              <strong className="tabular-nums">{formatNumber(totals.bulks)}</strong> bultos
            </span>
            <span className="text-base">
              Total costo: <strong className="tabular-nums">{formatMoney(totals.money)}</strong>
            </span>
          </div>
        </CardContent>
      </Card>

      {r && readOnly && (
        <p className="text-sm text-muted-foreground">
          Creado por {r.createdByName ?? '—'} el {formatDateTime(r.createdAt)}
          {r.invoiceDate && ` · factura del ${formatDate(r.invoiceDate)}`}.
        </p>
      )}

      {!readOnly && (
        // En celular/tablet la barra queda fija abajo, al alcance del pulgar.
        <div className="fixed inset-x-0 bottom-0 z-20 flex flex-wrap justify-end gap-2 border-t bg-card/95 p-3 backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0">
          <Button variant="ghost" className="mr-auto text-destructive" onClick={() => setDiscarding(true)} disabled={busy}>
            <XIcon /> {id ? 'Descartar' : 'Cancelar'}
          </Button>
          <Button variant="outline" onClick={onSave} disabled={busy}>
            {save.isPending && !confirm.isPending ? <Loader2Icon className="animate-spin" /> : <SaveIcon />} Guardar borrador
          </Button>
          <Button onClick={() => (buildRequest() ? setConfirming(true) : undefined)} disabled={busy || lines.length === 0}>
            {confirm.isPending ? <Loader2Icon className="animate-spin" /> : <CheckCircle2Icon />} Confirmar ingreso
          </Button>
        </div>
      )}

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Confirmar el ingreso?</AlertDialogTitle>
            <AlertDialogDescription>
              Entran al stock <strong>{formatNumber(totals.bulks)} bultos</strong> de {formatNumber(totals.products)} productos
              {totals.money > 0 && <> por {formatMoney(totals.money)}</>}. Después no se puede editar: un error se corrige con un ajuste de stock.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Revisar</AlertDialogCancel>
            <AlertDialogAction onClick={() => void onConfirm()}>Confirmar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={discarding} onOpenChange={setDiscarding}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{id ? '¿Descartar el borrador?' : '¿Salir sin guardar?'}</AlertDialogTitle>
            <AlertDialogDescription>
              {id ? 'Queda en el historial como descartado y no mueve stock.' : 'Se pierde lo cargado en esta pantalla.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Volver</AlertDialogCancel>
            <AlertDialogAction className={cn('bg-destructive hover:bg-destructive/90')} onClick={() => void onDiscard()}>
              {id ? 'Descartar' : 'Salir'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
