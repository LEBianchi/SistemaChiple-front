/**
 * Achica las fotos antes de subirlas: una foto de celular pesa 3–8 MB y con 2400 px del lado largo
 * la IA lee igual de bien la factura (sube más rápido con 4G y gasta menos). PDF y HEIC van tal cual.
 */
export const MAX_FILES = 5
export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const MAX_TOTAL_BYTES = 14 * 1024 * 1024
const MAX_SIDE = 2400
const QUALITY = 0.85

export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']

export const isPdf = (file: { type: string; name: string }) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

export function isAccepted(file: File): boolean {
  if (ACCEPTED_TYPES.includes(file.type)) return true
  // Algunos Android/iPhone no informan el tipo de las HEIC.
  return /\.(jpe?g|png|webp|heic|heif|pdf)$/i.test(file.name)
}

const resizable = (file: File) => ['image/jpeg', 'image/png', 'image/webp'].includes(file.type)

export async function prepareImage(file: File): Promise<File> {
  if (!resizable(file) || typeof createImageBitmap === 'undefined') return file
  try {
    // imageOrientation: respeta la rotación EXIF de la cámara.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    if (scale === 1 && file.size <= 1.5 * 1024 * 1024) {
      bitmap.close()
      return file
    }
    const width = Math.round(bitmap.width * scale)
    const height = Math.round(bitmap.height * scale)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.fillStyle = '#fff' // PNG con transparencia => fondo blanco
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY))
    if (!blob || blob.size >= file.size) return file
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg', lastModified: file.lastModified })
  } catch {
    return file // si el navegador no puede decodificarla, se manda original
  }
}
