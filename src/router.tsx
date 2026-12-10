import { lazy, Suspense, type ComponentType, type ReactNode } from 'react'
import { createBrowserRouter, type RouteObject } from 'react-router'
import { HomeRedirect, RedirectIfAuthenticated, RequireAuth } from '@/auth/guards'
import { SplashScreen } from '@/components/layout/SplashScreen'
import { NotFoundPage } from '@/pages/NotFoundPage'

/**
 * Code splitting por pantalla: el preventista en el celular descarga solo login + app de preventa,
 * nunca el código del back-office (y viceversa).
 */
function page<T extends Record<string, ComponentType>>(loader: () => Promise<T>, name: keyof T) {
  return lazy(async () => ({ default: (await loader())[name] as ComponentType }))
}

const LoginPage = page(() => import('@/features/auth/LoginPage'), 'LoginPage')
const BackofficeLayout = page(() => import('@/components/layout/BackofficeLayout'), 'BackofficeLayout')
const MobileLayout = page(() => import('@/components/layout/MobileLayout'), 'MobileLayout')
const BackofficeHome = page(() => import('@/features/home/BackofficeHome'), 'BackofficeHome')
const SalesHome = page(() => import('@/features/home/SalesHome'), 'SalesHome')
const UsersPage = page(() => import('@/features/users/UsersPage'), 'UsersPage')
const AccountPage = page(() => import('@/features/account/AccountPage'), 'AccountPage')
const ProductsPage = page(() => import('@/features/catalog/ProductsPage'), 'ProductsPage')
const CategoriesPage = page(() => import('@/features/catalog/CategoriesPage'), 'CategoriesPage')
const SuppliersPage = page(() => import('@/features/catalog/SuppliersPage'), 'SuppliersPage')
const StockPage = page(() => import('@/features/stock/StockPage'), 'StockPage')
const ReceiptsPage = page(() => import('@/features/receipts/ReceiptsPage'), 'ReceiptsPage')
const ReceiptEditorPage = page(() => import('@/features/receipts/ReceiptEditorPage'), 'ReceiptEditorPage')
const ScanInvoicePage = page(() => import('@/features/receipts/ScanInvoicePage'), 'ScanInvoicePage')
const CustomersPage = page(() => import('@/features/customers/CustomersPage'), 'CustomersPage')
const SalesCustomersPage = page(() => import('@/features/sales/SalesCustomersPage'), 'SalesCustomersPage')
const OrderCartPage = page(() => import('@/features/sales/OrderCartPage'), 'OrderCartPage')
const DesktopOrderCartPage = page(() => import('@/features/sales/OrderCartPage'), 'DesktopOrderCartPage')
const MyOrdersPage = page(() => import('@/features/sales/MyOrdersPage'), 'MyOrdersPage')
const SalesOrderDetailPage = page(() => import('@/features/sales/SalesOrderDetailPage'), 'SalesOrderDetailPage')
const OrdersPage = page(() => import('@/features/orders/OrdersPage'), 'OrdersPage')
const StockCountsPage = page(() => import('@/features/stock/StockCountsPage'), 'StockCountsPage')
const StockCountPage = page(() => import('@/features/stock/StockCountPage'), 'StockCountPage')
const OrderDetailPage = page(() => import('@/features/orders/OrderDetailPage'), 'OrderDetailPage')

const withSuspense = (node: ReactNode) => <Suspense fallback={<SplashScreen />}>{node}</Suspense>

export const routes: RouteObject[] = [
  {
    path: '/login',
    element: withSuspense(
      <RedirectIfAuthenticated>
        <LoginPage />
      </RedirectIfAuthenticated>,
    ),
  },
  { path: '/', element: <RequireAuth><HomeRedirect /></RequireAuth> },
  {
    // Back-office (PC): Admin y Depósito.
    path: '/admin',
    element: <RequireAuth roles={['Admin', 'Warehouse']} />,
    children: [
      {
        element: withSuspense(<BackofficeLayout />),
        children: [
          { index: true, element: <BackofficeHome /> },
          { path: 'productos', element: <ProductsPage /> },
          { path: 'categorias', element: <CategoriesPage /> },
          { path: 'proveedores', element: <SuppliersPage /> },
          { path: 'stock', element: <StockPage /> },
          { path: 'stock/cortes', element: <StockCountsPage /> },
          { path: 'stock/cortes/:id', element: <StockCountPage /> },
          { path: 'ingresos', element: <ReceiptsPage /> },
          { path: 'ingresos/nuevo', element: <ReceiptEditorPage /> },
          { path: 'ingresos/factura', element: <ScanInvoicePage /> },
          { path: 'ingresos/:id', element: <ReceiptEditorPage /> },
          { path: 'clientes', element: <CustomersPage /> },
          { path: 'pedidos', element: <OrdersPage /> },
          { path: 'pedidos/nuevo', element: <RequireAuth roles={['Admin']}><DesktopOrderCartPage /></RequireAuth> },
          { path: 'pedidos/revisar/:id', element: <RequireAuth roles={['Admin']}><DesktopOrderCartPage /></RequireAuth> },
          { path: 'pedidos/:id', element: <OrderDetailPage /> },
          { path: 'usuarios', element: <RequireAuth roles={['Admin']}><UsersPage /></RequireAuth> },
          { path: 'cuenta', element: <AccountPage /> },
        ],
      },
    ],
  },
  {
    // App de preventa (celular): Preventista (y Admin para supervisar).
    path: '/preventa',
    element: <RequireAuth roles={['Salesperson', 'Admin']} />,
    children: [
      {
        element: withSuspense(<MobileLayout />),
        children: [
          { index: true, element: <SalesHome /> },
          { path: 'pedido', element: <OrderCartPage /> },
          { path: 'pedido/:id', element: <OrderCartPage /> },
          { path: 'pedidos', element: <MyOrdersPage /> },
          { path: 'pedidos/:id', element: <SalesOrderDetailPage /> },
          { path: 'clientes', element: <SalesCustomersPage /> },
          { path: 'cuenta', element: <AccountPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]

export const router = createBrowserRouter(routes)
