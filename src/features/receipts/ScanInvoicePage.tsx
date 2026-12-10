import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftIcon, CameraIcon, FileTextIcon, ImagePlusIcon, Loader2Icon, ScanTextIcon, SparklesIcon, XIcon } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { getErrorMessage, isApiError } from '@/api/errors'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useSuppliers } from '@/features/catalog/api'
import { useOnlineStatus } from '@/lib/use-online-status'
import { formatNumber } from '@/lib/utils'
import { useScanInvoice } from './api'
import { ACCEPTED_TYPES, MAX_FILE_BYTES, MAX_FILES, MAX_TOTAL_BYTES, isAccepted, isPdf, prepareImage } from './image-prep'
import { scanStore } from './scan-store'

const AUTO = 'auto'

interface Page {
  key: string
  file: File
  url: string
}

/** Los errores de la lectura (invoice_*) traen un mensaje útil aunque sean 503/429. */
function scanErrorMessage(e: unknown): string {
  if (!isApiError(e)) return getErrorMessage(e)
  if (e.code.startsWith('invoice_') || e.code === 'duplicate_supplier_invoice' || e.code === 'supplier_unavailable') return e.message
  if (e.status === 429) return 'Leíste muchas facturas seguidas. Esperá un minuto y probá de nuevo.'
  if (e.status === 413) return 'Las hojas pesan demasiado. Sacá alguna o subí fotos en vez de PDF escaneado.'
  return getErrorMessage(e)
}

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toLocaleString('es-AR', { maximumFractionDigits: 1 })} MB`

/** Fase 7: sacar foto (o subir PDF) de la factura del proveedor => la IA arma el borrador del ingreso. */
export function ScanInvoicePage() {
  const navigate = useNavigate()
  const online = useOnlineStatus()
  const suppliers = useSuppliers({ isActive: true })
  const scan = useScanInvoice()
  const [pages, setPages] = useState<Page[]>([])
  const [supplierId, setSupplierId] = useState(AUTO)
  const [preparing, setPreparing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  /** Ya se leyó: mientras abre el borrador no se puede volver a mandar (sería un ingreso duplicado). */
  const [done, setDone] = useState(false)
  const cameraRef = useRef<HTMLInputElement>(null)
  const filesRef = useRef<HTMLInputElement>(null)

  // El borrador se abre apenas termina la lectura: que su código ya esté descargado.
  useEffect(() => {
    void import('./ReceiptEditorPage')
  }, [])

  // Vistas previas creadas (se liberan al salir).
  const previewUrls = useRef(new Set<string>())
  useEffect(() => {
    const urls = previewUrls.current
    return () => urls.forEach((u) => URL.revokeObjectURL(u))
  }, [])

  // Contador mientras lee (tarda entre 10 s y un minuto).
  useEffect(() => {
    if (!scan.isPending) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [scan.isPending])
  const elapsed = startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0

  const totalBytes = useMemo(() => pages.reduce((acc, p) => acc + p.file.size, 0), [pages])

  const addFiles = async (list: FileList | null) => {
    if (!list || list.length === 0) return
    setError(null)
    const incoming = Array.from(list)
    const rejected = incoming.filter((f) => !isAccepted(f))
    if (rejected.length > 0) toast.error(`${rejected.map((f) => f.name).join(', ')}: solo fotos (JPG, PNG, HEIC) o PDF.`)
    const room = MAX_FILES - pages.length
    const accepted = incoming.filter(isAccepted)
    if (accepted.length > room) toast.error(`Máximo ${MAX_FILES} hojas por factura.`)

    setPreparing(true)
    try {
      const prepared = await Promise.all(accepted.slice(0, Math.max(room, 0)).map(prepareImage))
      const tooBig = prepared.filter((f) => f.size > MAX_FILE_BYTES)
      if (tooBig.length > 0) toast.error(`${tooBig.map((f) => f.name).join(', ')}: pesa más de 10 MB.`)
      const ok = prepared.filter((f) => f.size <= MAX_FILE_BYTES)
      const added = ok.map((file) => ({ key: crypto.randomUUID(), file, url: URL.createObjectURL(file) }))
      added.forEach((p) => previewUrls.current.add(p.url))
      setPages((current) => [...current, ...added])
    } finally {
      setPreparing(false)
    }
  }

  const removePage = (key: string) => {
    const page = pages.find((p) => p.key === key)
    if (page) {
      URL.revokeObjectURL(page.url)
      previewUrls.current.delete(page.url)
    }
    setPages((current) => current.filter((p) => p.key !== key))
  }

  const onRead = async () => {
    setError(null)
    if (totalBytes > MAX_TOTAL_BYTES) {
      setError(`Las hojas pesan ${mb(totalBytes)}: el máximo es ${mb(MAX_TOTAL_BYTES)}. Sacá alguna o subí fotos en vez de PDF escaneado.`)
      return
    }
    const files = pages.map((p) => p.file)
    const started = Date.now()
    setStartedAt(started)
    setNow(started)
    try {
      const receipt = await scan.mutateAsync({ files, supplierId: supplierId === AUTO ? null : supplierId })
      setDone(true)
      // La foto queda solo en este dispositivo para verla al lado mientras se revisa.
      await scanStore.save(receipt.id, files).catch(() => undefined)
      const matched = receipt.lines.filter((l) => l.productId).length
      toast.success(
        `Se leyeron ${formatNumber(receipt.lines.length)} renglones` +
          (matched > 0 ? `: ${formatNumber(matched)} asociados solos.` : '. Asocialos a tus productos.'),
      )
      navigate(`/admin/ingresos/${receipt.id}`, { replace: true })
    } catch (e) {
      setError(scanErrorMessage(e))
    }
  }

  const busy = scan.isPending || preparing || done

  return (
    <div className="grid gap-6 pb-24 lg:pb-0">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" asChild aria-label="Volver a ingresos">
          <Link to="/admin/ingresos">
            <ArrowLeftIcon className="size-5" />
          </Link>
        </Button>
        <div>
          <h1 className="text-2xl font-bold">Ingreso desde factura</h1>
          <p className="text-sm text-muted-foreground">
            Sacale una foto a la factura del proveedor (o subí el PDF). Se arma un borrador para revisar: el stock entra recién al confirmar.
          </p>
        </div>
      </div>

      <Card>
        <CardContent className="grid gap-4">
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            data-testid="camera-input"
            onChange={(e) => (void addFiles(e.target.files), (e.target.value = ''))}
          />
          <input
            ref={filesRef}
            type="file"
            accept={[...ACCEPTED_TYPES, '.heic', '.heif', '.pdf'].join(',')}
            multiple
            className="hidden"
            data-testid="files-input"
            onChange={(e) => (void addFiles(e.target.files), (e.target.value = ''))}
          />

          <div className="grid gap-2 sm:grid-cols-2">
            <Button size="lg" className="h-14 text-base" onClick={() => cameraRef.current?.click()} disabled={busy || pages.length >= MAX_FILES}>
              <CameraIcon className="size-5" /> {pages.length === 0 ? 'Sacar foto' : 'Sacar otra hoja'}
            </Button>
            <Button size="lg" variant="outline" className="h-14 text-base" onClick={() => filesRef.current?.click()} disabled={busy || pages.length >= MAX_FILES}>
              <ImagePlusIcon className="size-5" /> Elegir fotos o PDF
            </Button>
          </div>

          {pages.length === 0 ? (
            <div className="grid gap-1 rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
              <p className="font-medium text-foreground">Para que se lea bien:</p>
              <p>• La factura entera, derecha y de cerca, con buena luz y sin sombras.</p>
              <p>• Si tiene varias hojas, una foto por hoja (hasta {MAX_FILES}), en orden.</p>
              <p>• La foto no se guarda en el servidor: solo se ve en este dispositivo mientras revisás.</p>
            </div>
          ) : (
            <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-label="Hojas de la factura">
              {pages.map((p, i) => (
                <li key={p.key} className="relative overflow-hidden rounded-lg border bg-muted">
                  {isPdf(p.file) ? (
                    <div className="flex aspect-[3/4] flex-col items-center justify-center gap-2 p-2 text-center text-xs text-muted-foreground">
                      <FileTextIcon className="size-10" />
                      <span className="line-clamp-2 break-all">{p.file.name}</span>
                    </div>
                  ) : (
                    <img src={p.url} alt={`Hoja ${i + 1}`} className="aspect-[3/4] w-full object-cover" />
                  )}
                  <span className="absolute top-1 left-1 rounded bg-background/90 px-1.5 text-xs font-medium">Hoja {i + 1}</span>
                  <Button
                    variant="secondary"
                    size="icon"
                    className="absolute top-1 right-1 size-8"
                    onClick={() => removePage(p.key)}
                    disabled={scan.isPending}
                    aria-label={`Quitar hoja ${i + 1}`}
                  >
                    <XIcon />
                  </Button>
                  <span className="absolute right-1 bottom-1 rounded bg-background/90 px-1.5 text-[10px] text-muted-foreground">{mb(p.file.size)}</span>
                </li>
              ))}
            </ol>
          )}

          <Field label="Proveedor" htmlFor="scan-supplier" hint="Si lo dejás en automático, se busca por el CUIT de la factura.">
            <Select value={supplierId} onValueChange={setSupplierId} disabled={busy}>
              <SelectTrigger id="scan-supplier">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={AUTO}>Detectar por CUIT</SelectItem>
                {(suppliers.data ?? []).map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          {error && (
            <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
              {error}
            </p>
          )}

          {scan.isPending && (
            <div role="status" className="flex items-center gap-3 rounded-md border bg-muted/50 p-4 text-sm">
              <SparklesIcon className="size-5 shrink-0 animate-pulse text-primary" />
              <div>
                <p className="font-medium">Leyendo la factura… {elapsed > 0 && <span className="tabular-nums text-muted-foreground">{elapsed} s</span>}</p>
                <p className="text-muted-foreground">Suele tardar entre 10 segundos y un minuto. No cierres esta pantalla.</p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="fixed inset-x-0 bottom-0 z-20 flex justify-end gap-2 border-t bg-card/95 p-3 backdrop-blur lg:static lg:border-0 lg:bg-transparent lg:p-0">
        <Button size="lg" className="w-full sm:w-auto" onClick={() => void onRead()} disabled={busy || pages.length === 0 || !online}>
          {busy ? <Loader2Icon className="animate-spin" /> : <ScanTextIcon />}
          {!online ? 'Sin conexión' : preparing ? 'Preparando fotos…' : scan.isPending ? 'Leyendo…' : done ? 'Abriendo el borrador…' : 'Leer factura'}
        </Button>
      </div>
    </div>
  )
}
