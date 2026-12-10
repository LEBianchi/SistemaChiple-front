import { createStore, del, entries, get, set } from 'idb-keyval'

/**
 * Fotos/PDF de la factura de un ingreso por foto, guardados SOLO en este dispositivo (IndexedDB).
 * El servidor no guarda las imágenes: las lee la IA y se descartan. Acá quedan para verlas al lado
 * del borrador mientras se revisa, y se borran al confirmar o descartar el ingreso (o a los 15 días).
 */
export interface ScanFile {
  name: string
  type: string
  data: ArrayBuffer
}

interface Entry {
  savedAt: number
  files: ScanFile[]
}

const scansDb = createStore('chiple-scans', 'files')
const MAX_AGE_MS = 15 * 86_400_000

async function toScanFile(file: File | Blob, name: string): Promise<ScanFile> {
  return { name, type: file.type || 'application/octet-stream', data: await file.arrayBuffer() }
}

export const scanStore = {
  async save(receiptId: string, files: File[]): Promise<void> {
    const stored = await Promise.all(files.map((f) => toScanFile(f, f.name)))
    await set(receiptId, { savedAt: Date.now(), files: stored } satisfies Entry, scansDb)
    void scanStore.prune()
  },

  async load(receiptId: string): Promise<ScanFile[]> {
    const entry = await get<Entry>(receiptId, scansDb)
    return entry?.files ?? []
  },

  remove: (receiptId: string) => del(receiptId, scansDb),

  /** Borra lo que quedó de borradores viejos (ej: se confirmaron desde otro dispositivo). */
  async prune(now = Date.now()): Promise<void> {
    const all = await entries<string, Entry>(scansDb)
    await Promise.all(all.filter(([, e]) => now - e.savedAt > MAX_AGE_MS).map(([key]) => del(key, scansDb)))
  },
}
