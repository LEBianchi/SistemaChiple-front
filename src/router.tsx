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
const CustomersPage = page(() => import('@/features/customers/CustomersPage'), 'CustomersPage')
const SalesCustomersPage = page(() => import('@/features/sales/SalesCustomersPage'), 'SalesCustomersPage')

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
          { path: 'ingresos', element: <ReceiptsPage /> },
          { path: 'ingresos/nuevo', element: <ReceiptEditorPage /> },
          { path: 'ingresos/:id', element: <ReceiptEditorPage /> },
          { path: 'clientes', element: <CustomersPage /> },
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
          { path: 'clientes', element: <SalesCustomersPage /> },
          { path: 'cuenta', element: <AccountPage /> },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
]

export const router = createBrowserRouter(routes)
