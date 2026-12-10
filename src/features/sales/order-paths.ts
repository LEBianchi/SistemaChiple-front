import type { OrderCartPaths } from './OrderCart'

/** Rutas del flujo de pedidos en el celular (preventa) y en la PC (Admin). */
export const ORDER_PATHS: Record<'mobile' | 'desktop', OrderCartPaths> = {
  mobile: {
    order: (id) => `/preventa/pedidos/${id}`,
    review: (id) => `/preventa/pedido/${id}`,
    list: '/preventa/pedidos',
  },
  desktop: {
    order: (id) => `/admin/pedidos/${id}`,
    review: (id) => `/admin/pedidos/revisar/${id}`,
    list: '/admin/pedidos',
  },
}
