import { useEffect, useState } from 'react'
import { ExternalLinkIcon, FileTextIcon, ImageOffIcon, ReceiptTextIcon, ZoomInIcon, ZoomOutIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { isPdf } from './image-prep'
import { scanStore } from './scan-store'

interface ViewPage {
  name: string
  type: string
  url: string
}

/** Carga las hojas guardadas en ESTE dispositivo (null = cargando). */
function useScanPages(receiptId: string): ViewPage[] | null {
  const [pages, setPages] = useState<ViewPage[] | null>(null)

  useEffect(() => {
    let cancelled = false
    let urls: string[] = []
    scanStore
      .load(receiptId)
      .catch(() => [])
      .then((files) => {
        if (cancelled) return
        const loaded = files.map((f) => ({ name: f.name, type: f.type, url: URL.createObjectURL(new Blob([f.data], { type: f.type })) }))
        urls = loaded.map((p) => p.url)
        setPages(loaded)
      })
    return () => {
      cancelled = true
      urls.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [receiptId])

  return pages
}

function Pages({ pages, tall }: { pages: ViewPage[]; tall?: boolean }) {
  const [zoomed, setZoomed] = useState<number | null>(null)
  return (
    <div className="grid gap-3">
      {pages.map((p, i) => (
        <figure key={p.url} className="grid gap-1">
          <figcaption className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              Hoja {i + 1} de {pages.length}
            </span>
            {isPdf(p) ? (
              <a href={p.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                Abrir PDF <ExternalLinkIcon className="size-3" />
              </a>
            ) : (
              <Button variant="ghost" size="sm" className="h-7" onClick={() => setZoomed(zoomed === i ? null : i)}>
                {zoomed === i ? <ZoomOutIcon /> : <ZoomInIcon />} {zoomed === i ? 'Achicar' : 'Ampliar'}
              </Button>
            )}
          </figcaption>
          {isPdf(p) ? (
            <object data={p.url} type="application/pdf" aria-label={`Factura hoja ${i + 1}`} className={cn('w-full rounded-md border bg-muted', tall ? 'h-[70vh]' : 'h-[60dvh]')}>
              <div className="flex flex-col items-center gap-2 p-6 text-center text-sm text-muted-foreground">
                <FileTextIcon className="size-8" />
                Este navegador no muestra el PDF acá: usá "Abrir PDF".
              </div>
            </object>
          ) : (
            <div className="overflow-auto rounded-md border bg-muted">
              <img
                src={p.url}
                alt={`Factura hoja ${i + 1}`}
                className={cn('block max-w-none cursor-zoom-in', zoomed === i ? 'w-[250%] cursor-zoom-out' : 'w-full')}
                onClick={() => setZoomed(zoomed === i ? null : i)}
              />
            </div>
          )}
        </figure>
      ))}
    </div>
  )
}

const NotHere = () => (
  <div className="flex flex-col items-center gap-2 rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
    <ImageOffIcon className="size-8" />
    La foto de la factura no se guarda en el servidor: solo se ve en el dispositivo donde se cargó.
  </div>
)

/**
 * La factura al lado del borrador para comparar renglón por renglón.
 * Pantalla grande: panel fijo a la izquierda. Celular/tablet: botón que la abre a pantalla completa.
 */
export function InvoiceViewer({ receiptId, className }: { receiptId: string; className?: string }) {
  const pages = useScanPages(receiptId)
  const [open, setOpen] = useState(false)
  if (pages === null) return null

  return (
    <>
      {/* xl+: panel pegado mientras se scrollean los renglones */}
      <Card className={cn('hidden gap-3 py-4 xl:sticky xl:top-6 xl:flex xl:max-h-[calc(100dvh-3rem)] xl:overflow-y-auto', className)}>
        <CardContent className="grid gap-3 px-4">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <ReceiptTextIcon className="size-4" /> Factura
          </h2>
          {pages.length > 0 ? <Pages pages={pages} tall /> : <NotHere />}
        </CardContent>
      </Card>

      {/* < xl: botón */}
      <div className="xl:hidden">
        {pages.length > 0 ? (
          <Button variant="outline" className="w-full" onClick={() => setOpen(true)}>
            <ReceiptTextIcon /> Ver la factura ({pages.length} {pages.length === 1 ? 'hoja' : 'hojas'})
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">La foto de la factura solo se ve en el dispositivo donde se cargó.</p>
        )}
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[96dvh] sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Factura</DialogTitle>
            <DialogDescription>Tocá la foto para ampliarla. Cerrá para seguir revisando.</DialogDescription>
          </DialogHeader>
          <Pages pages={pages} />
        </DialogContent>
      </Dialog>
    </>
  )
}
