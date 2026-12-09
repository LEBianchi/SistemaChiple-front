// Genera los íconos de la PWA a partir de public/favicon.svg.  Uso: npm run icons
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'

const svg = await readFile(new URL('../public/favicon.svg', import.meta.url))
const out = (name) => new URL(`../public/${name}`, import.meta.url).pathname

await sharp(svg).resize(192, 192).png().toFile(out('pwa-192x192.png'))
await sharp(svg).resize(512, 512).png().toFile(out('pwa-512x512.png'))
await sharp(svg).resize(180, 180).png().toFile(out('apple-touch-icon.png'))

// Maskable: el sistema recorta el ícono (círculo, squircle...), dejamos margen de seguridad.
const inner = await sharp(svg).resize(360, 360).png().toBuffer()
await sharp({ create: { width: 512, height: 512, channels: 4, background: '#c2410c' } })
  .composite([{ input: inner, gravity: 'center' }])
  .png()
  .toFile(out('maskable-512x512.png'))

console.log('Íconos generados en /public')
