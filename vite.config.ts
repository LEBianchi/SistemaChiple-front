import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import { mockApiPlugin } from './scripts/mock-api.ts'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // En DEV el front llama a /api/... y Vite lo reenvía a la API (.NET o el mock).
  // Así no hay CORS ni problemas con el certificado de desarrollo.
  const devApiTarget = env.DEV_API_TARGET || 'https://localhost:7180'
  const useMock = mode === 'mock' // npm run dev:mock => API simulada, sin backend

  return {
    plugins: [
      ...(useMock ? [mockApiPlugin()] : []),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt', // avisamos "hay una versión nueva" en vez de recargar de golpe
        includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
        manifest: {
          name: 'Chiple — Gestión y Preventa',
          short_name: 'Chiple',
          description: 'Gestión comercial, stock y preventa de la distribuidora.',
          lang: 'es-AR',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          background_color: '#fffaf5',
          theme_color: '#c2410c',
          icons: [
            { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
            { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
            { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
          navigateFallback: '/index.html',
          // La API NUNCA pasa por el cache del service worker (auth, stock en tiempo real).
          // El cache offline de catálogo/clientes va por IndexedDB (Fase 4).
          navigateFallbackDenylist: [/^\/api\//],
          cleanupOutdatedCaches: true,
        },
        devOptions: { enabled: false },
      }),
    ],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      port: 5173,
      proxy: useMock
        ? undefined
        : {
            '/api': { target: devApiTarget, changeOrigin: true, secure: false },
            '/health': { target: devApiTarget, changeOrigin: true, secure: false },
          },
    },
  }
})
