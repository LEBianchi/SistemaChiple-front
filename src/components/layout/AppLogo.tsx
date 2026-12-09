import { cn } from '@/lib/utils'

/** Logo de Chiple (mismo dibujo que el ícono instalable: public/favicon.svg). */
export function AppLogo({ className, withText = true, textClassName }: { className?: string; withText?: boolean; textClassName?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2', className)}>
      <svg viewBox="0 0 512 512" className="size-8 shrink-0" aria-hidden="true">
        <rect width="512" height="512" rx="112" fill="#c2410c" />
        <path d="M352 168a128 128 0 1 0 0 176" fill="none" stroke="#fff" strokeWidth="64" strokeLinecap="round" />
        <circle cx="256" cy="256" r="34" fill="#fbbf24" />
      </svg>
      {withText && <span className={cn('text-xl font-bold tracking-tight', textClassName)}>Chiple</span>}
    </span>
  )
}
