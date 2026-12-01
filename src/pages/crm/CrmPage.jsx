import { lazy } from 'react'
import { ShoppingCart, Users, Plus } from 'lucide-react'
import TabbedPage from '@/components/ui/TabbedPage'

const OrdersPage = lazy(() => import('@/pages/orders/OrdersPage'))
const CustomersPage = lazy(() => import('@/pages/customers/CustomersPage'))
const QuickSalePage = lazy(() => import('@/pages/orders/QuickSalePage'))

const TABS = [
  { id: 'ventes',  label: 'Ventes',  icon: ShoppingCart, module: 'orders',    Component: OrdersPage },
  { id: 'clients', label: 'Clients', icon: Users,        module: 'customers', Component: CustomersPage },
  { id: 'nouvelle-vente', label: 'Nouvelle vente', icon: Plus, module: 'orders', action: 'create', Component: QuickSalePage },
]

export default function CrmPage() {
  return <TabbedPage tabs={TABS} />
}
