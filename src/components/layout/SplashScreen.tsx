import { AppLogo } from './AppLogo'

export function SplashScreen() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4" role="status" aria-live="polite">
      <AppLogo className="animate-pulse" />
      <span className="sr-only">Cargando…</span>
    </div>
  )
}
