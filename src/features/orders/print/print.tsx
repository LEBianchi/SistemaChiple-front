import { flushSync } from 'react-dom'
import { createRoot, type Root } from 'react-dom/client'
import type { BusinessInfoDto, OrderDto, PrintFormat } from '@/api/types'
import { PrintableDeliveryNote } from './PrintableDeliveryNote'

/**
 * Impresión con el diálogo del sistema (window.print). Desde el celular eso abre el servicio de impresión
 * de Android (Mopria / plugin del fabricante) o AirPrint en iPhone, que encuentran solas las impresoras WiFi
 * de la misma red. No hace falta app ni driver.
 *
 * El remito se dibuja en un contenedor propio (#chiple-print) que en pantalla está oculto y al imprimir es
 * lo ÚNICO visible (ver index.css). El contenedor no se borra después de imprimir: en Android el diálogo
 * es asíncrono y borrarlo antes de tiempo imprime una hoja en blanco.
 */
const CONTAINER_ID = 'chiple-print'
const PAGE_STYLE_ID = 'chiple-print-page'
let root: Root | null = null

function container(): HTMLElement {
  let el = document.getElementById(CONTAINER_ID)
  if (!el) {
    el = document.createElement('div')
    el.id = CONTAINER_ID
    document.body.appendChild(el)
    root = null
  }
  root ??= createRoot(el)
  return el
}

/** Espera a que carguen las imágenes (logo) para que salgan en el papel. Máximo 2 s. */
function imagesLoaded(el: HTMLElement) {
  const pending = Array.from(el.querySelectorAll('img')).filter((img) => !img.complete)
  if (pending.length === 0) return Promise.resolve()
  return Promise.race([
    Promise.all(
      pending.map(
        (img) =>
          new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true })
            img.addEventListener('error', () => resolve(), { once: true })
          }),
      ),
    ),
    new Promise((resolve) => setTimeout(resolve, 2000)),
  ])
}

const pxToMm = (px: number) => Math.ceil((px * 25.4) / 96)

function setPageStyle(css: string) {
  let style = document.getElementById(PAGE_STYLE_ID) as HTMLStyleElement | null
  if (!style) {
    style = document.createElement('style')
    style.id = PAGE_STYLE_ID
    document.head.appendChild(style)
  }
  style.textContent = css
}

export async function printDeliveryNote(order: OrderDto, business: BusinessInfoDto, format: PrintFormat) {
  const el = container()
  el.dataset.format = format
  flushSync(() => root!.render(<PrintableDeliveryNote order={order} business={business} format={format} />))
  await imagesLoaded(el)

  if (format === 'ticket') {
    // Rollo continuo: la "hoja" mide lo que mide el remito (si no, la térmica corta en pedazos).
    el.style.display = 'block'
    const heightMm = pxToMm(el.scrollHeight) + 10
    el.style.display = ''
    setPageStyle(`@page { size: 80mm ${Math.max(heightMm, 60)}mm; margin: 3mm 4mm; }`)
  } else {
    setPageStyle('@page { size: A4 portrait; margin: 12mm; }')
  }

  const previousTitle = document.title
  // El título sugiere el nombre del archivo si eligen "Guardar como PDF".
  document.title = `Remito ${order.deliveryNote?.number ?? order.id}`
  try {
    window.print()
  } finally {
    setTimeout(() => (document.title = previousTitle), 1000)
  }
}
