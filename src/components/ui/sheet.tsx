import type { ComponentProps } from 'react'
import { XIcon } from 'lucide-react'
import { Dialog as SheetPrimitive } from 'radix-ui'
import { cn } from '@/lib/utils'

const Sheet = (props: ComponentProps<typeof SheetPrimitive.Root>) => <SheetPrimitive.Root data-slot="sheet" {...props} />
const SheetTrigger = (props: ComponentProps<typeof SheetPrimitive.Trigger>) => <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />
const SheetClose = (props: ComponentProps<typeof SheetPrimitive.Close>) => <SheetPrimitive.Close data-slot="sheet-close" {...props} />

/** Panel lateral: izquierdo (menú del back-office) o derecho (detalle, ej. kardex). */
function SheetContent({
  className,
  children,
  side = 'left',
  ...props
}: ComponentProps<typeof SheetPrimitive.Content> & { side?: 'left' | 'right' }) {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50" />
      <SheetPrimitive.Content
        data-slot="sheet-content"
        className={cn(
          'fixed inset-y-0 z-50 flex h-full max-w-[85vw] flex-col shadow-lg outline-none',
          side === 'left' ? 'left-0 w-72' : 'right-0 w-full bg-card sm:max-w-lg',
          className,
        )}
        {...props}
      >
        {children}
        <SheetPrimitive.Close className="absolute top-4 right-4 rounded-sm p-1 opacity-70 hover:opacity-100">
          <XIcon className="size-5" />
          <span className="sr-only">Cerrar</span>
        </SheetPrimitive.Close>
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  )
}
const SheetTitle = (props: ComponentProps<typeof SheetPrimitive.Title>) => <SheetPrimitive.Title {...props} />
const SheetDescription = (props: ComponentProps<typeof SheetPrimitive.Description>) => <SheetPrimitive.Description {...props} />

export { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger }
