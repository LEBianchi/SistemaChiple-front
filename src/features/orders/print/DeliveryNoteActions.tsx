import { useState } from 'react'
import { DownloadIcon, PrinterIcon, Share2Icon } from 'lucide-react'
import { toast } from 'sonner'
import { getErrorMessage } from '@/api/errors'
import type { OrderDto, PrintFormat } from '@/api/types'
import { Button } from '@/components/ui/button'
import { DEFAULT_BUSINESS, useBusinessInfo } from '@/features/sales/offline/offline-cache'
import { cn } from '@/lib/utils'
import { printDeliveryNote } from './print'
import { downloadDeliveryNote, shareDeliveryNote } from './share'

const FORMAT_KEY = 'chiple.printFormat'
const FORMATS: { value: PrintFormat; label: string }[] = [
  { value: 'a4', label: 'Hoja A4' },
  { value: 'ticket', label: 'Ticket 80 mm' },
]

/** El formato elegido queda guardado en ESTE dispositivo (el celular de cada preventista recuerda el suyo). */
function readFormat(): PrintFormat {
  try {
    return localStorage.getItem(FORMAT_KEY) === 'ticket' ? 'ticket' : 'a4'
  } catch {
    return 'a4'
  }
}

/**
 * Imprimir (diálogo del sistema: impresoras WiFi por Mopria/AirPrint), compartir el PDF (WhatsApp)
 * y descargarlo. Todo se arma en el dispositivo: funciona sin señal con el remito guardado.
 */
export function DeliveryNoteActions({ order, variant }: { order: OrderDto; variant: 'mobile' | 'desktop' }) {
  const business = useBusinessInfo()
  const [format, setFormat] = useState<PrintFormat>(readFormat)
  const [busy, setBusy] = useState<'print' | 'share' | 'download' | null>(null)
  const mobile = variant === 'mobile'

  function chooseFormat(value: PrintFormat) {
    setFormat(value)
    try {
      localStorage.setItem(FORMAT_KEY, value)
    } catch {
      // modo privado: no se recuerda, no pasa nada
    }
  }

  async function run(kind: 'print' | 'share' | 'download') {
    setBusy(kind)
    try {
      // Si todavía no llegaron los datos de la distribuidora, se esperan (si no, sale el encabezado genérico).
      const info = business.data ?? (await business.refetch()).data ?? DEFAULT_BUSINESS
      if (kind === 'print') await printDeliveryNote(order, info, format)
      else if (kind === 'download') await downloadDeliveryNote(order, info)
      else {
        const result = await shareDeliveryNote(order, info)
        if (result === 'downloaded') toast.info('Se descargó el PDF: adjuntalo en el chat de WhatsApp que se abrió.')
      }
    } catch (error) {
      toast.error(kind === 'print' ? 'No se pudo abrir la impresión.' : `No se pudo generar el PDF. ${getErrorMessage(error)}`)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className={cn('grid gap-3', !mobile && 'sm:flex sm:flex-wrap sm:items-center')}>
      <div className="flex gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label="Formato de impresión">
        {FORMATS.map((f) => (
          <button
            key={f.value}
            type="button"
            role="radio"
            aria-checked={format === f.value}
            onClick={() => chooseFormat(f.value)}
            className={cn(
              'flex-1 rounded-md px-3 text-sm font-medium whitespace-nowrap transition-colors',
              mobile ? 'h-10' : 'h-8',
              format === f.value ? 'bg-card shadow-xs' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className={cn('grid gap-2', mobile ? 'grid-cols-2' : 'flex flex-wrap')}>
        <Button size={mobile ? 'lg' : 'default'} onClick={() => void run('print')} disabled={busy !== null}>
          <PrinterIcon /> {busy === 'print' ? 'Preparando…' : 'Imprimir'}
        </Button>
        <Button
          size={mobile ? 'lg' : 'default'}
          variant="outline"
          onClick={() => void run('share')}
          disabled={busy !== null}
          className="border-[#25D366] text-[#128C7E] hover:bg-[#25D366]/10"
        >
          <Share2Icon /> {busy === 'share' ? 'Armando PDF…' : 'WhatsApp'}
        </Button>
        <Button
          size={mobile ? 'lg' : 'default'}
          variant="ghost"
          onClick={() => void run('download')}
          disabled={busy !== null}
          className={cn(mobile && 'col-span-2')}
        >
          <DownloadIcon /> Descargar PDF
        </Button>
      </div>
    </div>
  )
}
