/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL base de la API en producción. Vacía en DEV (se usa el proxy de Vite). */
  readonly VITE_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
