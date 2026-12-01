import { lazy } from 'react'
import { Truck, ShoppingCart } from 'lucide-react'
import TabbedPage from '@/components/ui/TabbedPage'

const SuppliersPage = lazy(() => import('@/pages/suppliers/SuppliersPage'))
const PurchaseOrdersPage = lazy(() => import('@/pages/suppliers/PurchaseOrdersPage'))

const TABS = [
  { id: 'fournisseurs', label: 'Fournisseurs', icon: Truck,        module: 'suppliers',       Component: SuppliersPage },
  { id: 'commandes',    label: 'Commandes',    icon: ShoppingCart, module: 'purchase-orders', Component: PurchaseOrdersPage },
]

export default function SupplyPage() {
  return <TabbedPage tabs={TABS} />
}
