import { Toaster as Sonner, type ToasterProps } from 'sonner'

/** Arriba al centro: en el celular no tapa la barra de navegación inferior. */
function Toaster(props: ToasterProps) {
  return <Sonner position="top-center" richColors closeButton duration={4000} {...props} />
}

export { Toaster }
