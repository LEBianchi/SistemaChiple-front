import { useMemo, useState } from 'react'
import { AlertTriangleIcon, ArrowLeftIcon, CheckCircle2Icon, Link2Icon, Loader2Icon, PackagePlusIcon, PlusIcon, SaveIcon, SparklesIcon, Trash2Icon, XIcon } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { getErrorMessage, isApiError } from '@/api/errors'
import {
  RECEIPT_STATUS_LABELS,
  type ExtractedInvoice,
  type ExtractedInvoiceLine,
  type GoodsReceiptDto,
  type GoodsReceiptLineRequest,
  type ProductDto,
  type SaveGoodsReceiptRequest,
} from '@/api/types'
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useSuppliers } from '@/features/catalog/api'
import { ProductFormDialog } from '@/features/catalog/ProductFormDialog'
import { SupplierDialog } from '@/features/catalog/SupplierDialog'
import { parseDecimal } from '@/lib/validation'
import { cn, formatDate, formatDateTime, formatMoney, formatNumber, todayIso } from '@/lib/utils'
import { useConfirmReceipt, useDiscardReceipt, useReceipt, useSaveReceipt } from './api'
import { InvoiceViewer } from './InvoiceViewer'
import { ProductPicker } from './ProductPicker'
import { scanStore } from './scan-store'

const NONE = 'none'

interface Line {
  key: string
  /** '' = renglón leído de la factura todavía sin asociar a un producto. */
  productId: string
  presentationId: string | null
  code: string
  name: string
  unitsPerBulk: number
  quantity: string
  unitCost: string
  /** Ingreso por foto: cómo figura en la factura (null = renglón cargado a mano). */
  rawDescription: string | null
  supplierCode: string | null
  /** Renglón original leído por la IA (para avisos: unidades por bulto, cantidad con decimales). */
  scanned: ExtractedInvoiceLine | null
}

interface Header {
  supplierId: string
  invoiceNumber: string
  invoiceDate: string
  notes: string
}

const emptyHeader = (): Header => ({ supplierId: NONE, invoiceNumber: '', invoiceDate: todayIso(), notes: '' })

const collapse = (text: string) => text.trim().replace(/\s+/g, ' ').toUpperCase()

/** Asocia cada renglón del borrador con el renglón original que leyó la IA (misma descripción y código). */
function scannedLines(r: GoodsReceiptDto): (ExtractedInvoiceLine | null)[] {
  if (r.source !== 'InvoiceScan' || !r.scan) return r.lines.map(() => null)
  const pool = r.scan.lines.map((l) => ({ line: l, used: false }))
  return r.lines.map((l) => {
    const raw = collapse(l.rawDescription)
    const found = pool.find((p) => !p.used && collapse(p.line.description).slice(0, 250) === raw && (p.line.supplierCode ?? null) === (l.supplierProductCode ?? null))
      ?? pool.find((p) => !p.used && collapse(p.line.description).slice(0, 250) === raw)
    if (!found) return null
    found.used = true
    return found.line
  })
}

function fromReceipt(r: GoodsReceiptDto): { header: Header; lines: Line[] } {
  const scanned = scannedLines(r)
  const isScan = r.source === 'InvoiceScan'
  return {
    header: {
      supplierId: r.supplierId ?? NONE,
      invoiceNumber: r.supplierInvoiceNumber ?? '',
      invoiceDate: r.invoiceDate ?? '',
      notes: r.notes ?? '',
    },
    lines: r.lines.map((l, i) => ({
      key: l.id,
      productId: l.productId ?? '',
      presentationId: l.presentationId,
      code: l.productCode ?? '',
      name: l.productName ?? l.rawDescription,
      unitsPerBulk: l.unitsPerPresentation ?? 1,
      quantity: String(l.quantity),
      unitCost: l.unitCost ? String(l.unitCost).replace('.', ',') : '',
      // En un ingreso por foto se conserva SIEMPRE cómo lo llama la factura (así se aprende al confirmar).
      rawDescription: isScan && (l.supplierProductCode || !l.productId || l.rawDescription !== l.productName) ? l.rawDescription : null,
      supplierCode: isScan ? (l.supplierProductCode ?? null) : null,
      scanned: scanned[i] ?? null,
    })),
  }
}

const titleCase = (text: string) => text.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, space: string, letter: string) => space + letter.toUpperCase())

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
  /** Renglón de la factura que se está asociando (diálogo con buscador). */
  const [matching, setMatching] = useState<Line | null>(null)
  /** Renglón de la factura para el que se crea un producto nuevo. */
  const [creatingFor, setCreatingFor] = useState<Line | null>(null)
  const [creatingSupplier, setCreatingSupplier] = useState(false)

  const readOnly = !!r && r.status !== 'Draft'
  const busy = save.isPending || confirm.isPending || discard.isPending
  const isScan = r?.source === 'InvoiceScan'
  const scan = isScan ? (r?.scan ?? null) : null
  const unmatched = lines.filter((l) => !l.productId)
  // Con la factura al lado (pantallas xl) la columna de renglones es angosta: cada renglón se apila.
  const sideBySide = isScan && !!id && !readOnly
  const stack = sideBySide ? 'xl:grid-cols-[1fr_auto] xl:items-start' : ''

  const totals = useMemo(() => {
    let bulks = 0
    let money = 0
    for (const l of lines) {
      const q = qty(l)
      const c = cost(l)
      if (Number.isFinite(q)) bulks += q
      if (Number.isFinite(q) && Number.isFinite(c)) money += q * c
    }
    return { bulks, money, products: new Set(lines.filter((l) => l.productId).map((l) => l.productId)).size }
  }, [lines])

  const addProduct = (p: ProductDto) => {
    setLines((current) => {
      // Si ya está en el ingreso (cargado a mano), suma 1 bulto en vez de duplicar el renglón (escanear dos veces = 2 bultos).
      const existing = current.find((l) => l.productId === p.id && l.rawDescription === null)
      if (existing) {
        toast.info(`${p.name}: ${(qty(existing) || 0) + 1} bultos.`)
        return current.map((l) => (l === existing ? { ...l, quantity: String((qty(l) || 0) + 1) } : l))
      }
      return [
        ...current,
        {
          key: crypto.randomUUID(), productId: p.id, presentationId: p.presentationId, code: p.code, name: p.name, unitsPerBulk: p.unitsPerBulk,
          quantity: '1', unitCost: '', rawDescription: null, supplierCode: null, scanned: null,
        },
      ]
    })
  }

  const updateLine = (key: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))

  /** Asocia un renglón de la factura a un producto (se conserva cómo lo llama la factura). */
  const matchLine = (line: Line, p: ProductDto) => {
    updateLine(line.key, { productId: p.id, presentationId: p.presentationId, code: p.code, name: p.name, unitsPerBulk: p.unitsPerBulk })
    setErrors((current) => {
      const next = { ...current }
      delete next[`${line.key}.product`]
      return next
    })
    setMatching(null)
  }

  /**
   * Valida en el cliente (mismas reglas que el backend) y arma el request.
   * Para confirmar, además, todos los renglones tienen que estar asociados a un producto.
   */
  const buildRequest = ({ forConfirm = false } = {}): SaveGoodsReceiptRequest | null => {
    const next: Record<string, string> = {}
    lines.forEach((l) => {
      const q = qty(l)
      if (!Number.isFinite(q) || q < 1 || q > 100_000) next[`${l.key}.quantity`] = 'Cantidad entera de 1 a 100.000.'
      const c = cost(l)
      if (!Number.isFinite(c) || c < 0) next[`${l.key}.unitCost`] = 'Costo inválido.'
      if (forConfirm && !l.productId) next[`${l.key}.product`] = 'Asocialo a un producto (o quitalo) para poder confirmar.'
    })
    if (header.invoiceNumber.length > 40) next.invoiceNumber = 'Máximo 40 caracteres.'
    if (header.invoiceDate && header.invoiceDate > todayIso()) next.invoiceDate = 'No puede ser una fecha futura.'
    setErrors(next)
    if (Object.keys(next).length > 0) {
      const missing = forConfirm ? lines.filter((l) => !l.productId).length : 0
      toast.error(missing > 0 ? `Faltan asociar ${missing} ${missing === 1 ? 'renglón' : 'renglones'} de la factura.` : 'Revisá los campos marcados.')
      return null
    }
    return {
      supplierId: header.supplierId === NONE ? null : header.supplierId,
      supplierInvoiceNumber: header.invoiceNumber.trim() || null,
      invoiceDate: header.invoiceDate || null,
      notes: header.notes.trim() || null,
      lines: lines.map((l): GoodsReceiptLineRequest => {
        const base = { productId: l.productId || null, presentationId: l.productId ? l.presentationId : null, quantity: qty(l), unitCost: cost(l) }
        return l.rawDescription === null ? base : { ...base, rawDescription: l.rawDescription, supplierProductCode: l.supplierCode }
      }),
      rowVersion: r?.rowVersion,
    }
  }

  const handleError = (error: unknown) => {
    if (isApiError(error) && error.code === 'duplicate_supplier_invoice') setErrors((e) => ({ ...e, invoiceNumber: error.message }))
    toast.error(getErrorMessage(error))
  }

  const saveDraft = async ({ goToSaved = true, forConfirm = false } = {}): Promise<GoodsReceiptDto | null> => {
    const body = buildRequest({ forConfirm })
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
    const saved = await saveDraft({ goToSaved: false, forConfirm: true }) // primero se guarda lo último que se tipeó
    if (!saved) return
    try {
      await confirm.mutateAsync({ id: saved.id, rowVersion: saved.rowVersion })
      void scanStore.remove(saved.id).catch(() => undefined)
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
    void scanStore.remove(id).catch(() => undefined)
    toast.success('Borrador descartado.')
    navigate('/admin/ingresos')
  }

  const supplierOptions = (suppliers.data ?? []).filter((s) => s.isActive || s.id === r?.supplierId)
  const headerSupplier = header.supplierId === NONE ? undefined : header.supplierId
  const newProductInitial = useMemo(() => (creatingFor ? newProductFrom(creatingFor, headerSupplier) : undefined), [creatingFor, headerSupplier])
  const newSupplierInitial = useMemo(
    () => ({ name: scan?.supplierName ? titleCase(scan.supplierName) : null, taxId: scan?.supplierTaxId ?? null }),
    [scan],
  )

  const editor = (
    <div className="grid min-w-0 gap-6">
      {scan && (
        <ScanSummary
          scan={scan}
          linesTotal={totals.money}
          unmatched={unmatched.length}
          supplierMissing={header.supplierId === NONE}
          readOnly={readOnly}
          onCreateSupplier={() => setCreatingSupplier(true)}
        />
      )}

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
              <div className={cn('hidden grid-cols-[1fr_110px_150px_130px_40px] gap-3 px-2 text-xs font-medium text-muted-foreground md:grid', sideBySide && 'xl:hidden')}>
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
                const label = l.productId ? l.name : (l.rawDescription ?? l.name)
                const hints = lineHints(l)
                return (
                  <div
                    key={l.key}
                    className={cn(
                      'grid grid-cols-[1fr_auto] items-start gap-x-3 gap-y-2 rounded-lg border p-2 md:grid-cols-[1fr_110px_150px_130px_40px] md:items-center',
                      stack,
                      !l.productId && 'border-amber-400 bg-amber-50/60 dark:bg-amber-950/20',
                      errors[`${l.key}.product`] && 'border-destructive',
                    )}
                    data-testid="receipt-line"
                  >
                    <div className="min-w-0 self-center">
                      {l.productId ? (
                        <>
                          <div className="truncate font-medium">{l.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {l.code} · bulto x {l.unitsPerBulk}
                            {Number.isFinite(q) && ` = ${formatNumber(q * l.unitsPerBulk)} u.`}
                          </div>
                        </>
                      ) : (
                        <div className="flex items-center gap-1.5 text-sm font-medium text-amber-800 dark:text-amber-300">
                          <AlertTriangleIcon className="size-4 shrink-0" /> Sin asociar a un producto
                        </div>
                      )}
                      {l.rawDescription !== null && (
                        <div className="truncate text-xs text-muted-foreground" title={l.rawDescription}>
                          Factura: {l.rawDescription}
                          {l.supplierCode && ` · cód. ${l.supplierCode}`}
                        </div>
                      )}
                      {hints.map((h) => (
                        <div key={h} className="text-xs text-amber-700 dark:text-amber-400">
                          {h}
                        </div>
                      ))}
                      {!readOnly && l.rawDescription !== null && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          <Button variant={l.productId ? 'ghost' : 'secondary'} size="sm" className="h-7" onClick={() => setMatching(l)} aria-label={`${l.productId ? 'Cambiar' : 'Asociar'} producto de ${l.rawDescription}`}>
                            <Link2Icon /> {l.productId ? 'Cambiar' : 'Asociar producto'}
                          </Button>
                          {!l.productId && (
                            <Button variant="ghost" size="sm" className="h-7" onClick={() => setCreatingFor(l)} aria-label={`Crear producto para ${l.rawDescription}`}>
                              <PlusIcon /> Es nuevo: crearlo
                            </Button>
                          )}
                        </div>
                      )}
                      {errors[`${l.key}.product`] && <p className="mt-1 text-xs text-destructive">{errors[`${l.key}.product`]}</p>}
                    </div>
                    {!readOnly ? (
                      <Button variant="ghost" size="icon" className={cn('md:order-last', sideBySide && 'xl:order-none')} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} aria-label={`Quitar ${label}`}>
                        <Trash2Icon className="text-destructive" />
                      </Button>
                    ) : (
                      <span className={cn('md:order-last', sideBySide && 'xl:order-none')} />
                    )}
                    <div className={cn('col-span-2 grid grid-cols-2 gap-2 md:contents', sideBySide && 'xl:grid')}>
                      <div>
                        <Input
                          inputMode="numeric"
                          aria-label={`Bultos de ${label}`}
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
                          aria-label={`Costo por bulto de ${label}`}
                          placeholder="0"
                          value={l.unitCost}
                          disabled={readOnly}
                          aria-invalid={!!errors[`${l.key}.unitCost`]}
                          onChange={(e) => updateLine(l.key, { unitCost: e.target.value })}
                        />
                      </div>
                    </div>
                    <span className={cn('col-span-2 text-right text-sm tabular-nums text-muted-foreground md:col-span-1 md:text-base md:text-foreground', sideBySide && 'xl:col-span-2 xl:text-sm')}>
                      {subtotal !== null ? formatMoney(subtotal) : '—'}
                    </span>
                  </div>
                )
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-1 border-t pt-3 text-sm">
            {unmatched.length > 0 && (
              <span className="mr-auto font-medium text-amber-700 dark:text-amber-400">
                {formatNumber(unmatched.length)} sin asociar
              </span>
            )}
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
          {r.invoiceDate && ` · factura del ${formatDate(r.invoiceDate)}`}
          {isScan && ' · cargado desde foto'}.
        </p>
      )}
    </div>
  )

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
            {isScan && (
              <Badge variant="secondary">
                <SparklesIcon /> Desde foto
              </Badge>
            )}
          </h1>
          <p className="text-sm text-muted-foreground">
            {r?.status === 'Confirmed'
              ? `Confirmado por ${r.confirmedByName ?? '—'} el ${formatDateTime(r.confirmedAt)}.`
              : r?.status === 'Discarded'
                ? 'Descartado: no movió stock.'
                : isScan
                  ? 'Revisá lo que leyó la IA contra la factura: cantidades, costos y a qué producto corresponde cada renglón. El stock entra al confirmar.'
                  : 'Mientras sea borrador NO mueve stock. El stock entra al confirmar.'}
          </p>
        </div>
      </div>

      {isScan && id && !readOnly ? (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] xl:items-start">
          <InvoiceViewer receiptId={id} />
          {editor}
        </div>
      ) : (
        editor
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
          <Button onClick={() => (buildRequest({ forConfirm: true }) ? setConfirming(true) : undefined)} disabled={busy || lines.length === 0}>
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
              {isScan && ' La próxima factura de este proveedor va a asociar sola estos productos.'}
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

      <Dialog open={!!matching} onOpenChange={(o) => !o && setMatching(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>¿Qué producto es?</DialogTitle>
            <DialogDescription>
              En la factura dice: <strong className="text-foreground">{matching?.rawDescription}</strong>
              {matching?.supplierCode && <> (cód. {matching.supplierCode})</>}. Al confirmar se recuerda para las próximas facturas de este proveedor.
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-72">
            {matching && <ProductPicker key={matching.key} autoFocus onPick={(p) => matchLine(matching, p)} />}
          </div>
          {matching && !matching.productId && (
            <Button variant="outline" onClick={() => (setCreatingFor(matching), setMatching(null))}>
              <PlusIcon /> No está en el catálogo: crear producto nuevo
            </Button>
          )}
        </DialogContent>
      </Dialog>

      {/* Se montan solo al usarlos (no cargan categorías/marcas en cada ingreso). */}
      {creatingFor && (
        <ProductFormDialog
          open
          onOpenChange={(o) => !o && setCreatingFor(null)}
          product={null}
          initial={newProductInitial}
          onSaved={(p) => matchLine(creatingFor, p)}
        />
      )}

      {creatingSupplier && (
        <SupplierDialog
          supplier={null}
          open
          onOpenChange={setCreatingSupplier}
          initial={newSupplierInitial}
          onSaved={(s) => setHeader((h) => ({ ...h, supplierId: s.id }))}
        />
      )}
    </div>
  )
}

/** Avisos de un renglón leído de la factura (lo que conviene revisar a ojo). */
function lineHints(l: Line): string[] {
  const s = l.scanned
  if (!s) return []
  const hints: string[] = []
  if (!Number.isInteger(s.quantity)) hints.push(`La factura dice ${formatNumber(s.quantity)}: revisá si son bultos o unidades.`)
  if (l.productId && s.unitsPerPackage && s.unitsPerPackage > 1 && s.unitsPerPackage !== l.unitsPerBulk)
    hints.push(`La factura dice x ${s.unitsPerPackage} y el producto trae ${l.unitsPerBulk} por bulto: revisá la cantidad.`)
  return hints
}

/** Datos para el alta rápida de un producto a partir del renglón de la factura. */
function newProductFrom(l: Line, supplierId: string | undefined) {
  const s = l.scanned
  const barcode = s?.barcode?.replace(/\D/g, '') ?? ''
  return {
    name: titleCase(l.rawDescription ?? l.name).slice(0, 150),
    barcode,
    unitsPerBulk: s?.unitsPerPackage && s.unitsPerPackage > 0 ? String(s.unitsPerPackage) : '',
    ...(supplierId ? { preferredSupplierId: supplierId } : {}),
  }
}

/** Lo que leyó la IA: proveedor, totales y avisos para revisar. */
function ScanSummary({
  scan,
  linesTotal,
  unmatched,
  supplierMissing,
  readOnly,
  onCreateSupplier,
}: {
  scan: ExtractedInvoice
  linesTotal: number
  unmatched: number
  supplierMissing: boolean
  readOnly: boolean
  onCreateSupplier: () => void
}) {
  const expected = scan.subtotal
  // Diferencia de más de $1 y 1 %: algo se leyó mal (o falta/sobra un renglón).
  const mismatch = expected !== null && expected > 0 && Math.abs(expected - linesTotal) > Math.max(1, expected * 0.01)
  const read = [
    scan.invoiceType && `Factura ${scan.invoiceType}`,
    scan.invoiceNumber && `N° ${scan.invoiceNumber}`,
    scan.invoiceDate && formatDate(scan.invoiceDate),
    scan.total !== null && `total ${formatMoney(scan.total)}`,
  ].filter(Boolean)

  return (
    <Card className="gap-3 border-primary/30 bg-primary/5 py-4">
      <CardContent className="grid gap-2 px-4 text-sm">
        <div className="flex items-center gap-2 font-semibold">
          <SparklesIcon className="size-4 text-primary" /> Leído de la factura
        </div>
        <p>
          <strong>{scan.supplierName ?? 'Proveedor no leído'}</strong>
          {scan.supplierTaxId && <span className="text-muted-foreground"> · CUIT {scan.supplierTaxId}</span>}
          {read.length > 0 && <span className="text-muted-foreground"> · {read.join(' · ')}</span>}
        </p>
        {!readOnly && supplierMissing && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
            <AlertTriangleIcon className="size-4 shrink-0" />
            <span className="flex-1">
              {scan.supplierTaxId ? 'No hay ningún proveedor con ese CUIT.' : 'No se leyó el CUIT del proveedor.'} Elegilo en la lista o crealo: así se aprende qué es cada artículo.
            </span>
            <Button size="sm" variant="outline" onClick={onCreateSupplier}>
              <PlusIcon /> Crear proveedor
            </Button>
          </div>
        )}
        {!readOnly && unmatched > 0 && (
          <p className="text-amber-800 dark:text-amber-300">
            {unmatched === 1 ? 'Hay 1 renglón' : `Hay ${unmatched} renglones`} sin asociar: tocá "Asociar producto" (o "Es nuevo: crearlo").
          </p>
        )}
        {!readOnly && mismatch && (
          <p className="text-amber-800 dark:text-amber-300">
            La suma de los renglones ({formatMoney(linesTotal)}) no coincide con el subtotal de la factura ({formatMoney(expected)}). Revisá cantidades y costos.
          </p>
        )}
        {scan.warnings.length > 0 && (
          <ul className="list-inside list-disc text-muted-foreground">
            {scan.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
