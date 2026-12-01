import { lazy } from 'react'
import { Package, Layers, ClipboardCheck } from 'lucide-react'
import TabbedPage from '@/components/ui/TabbedPage'

const ProductsPage = lazy(() => import('@/pages/products/ProductsPage'))
const CategoriesPage = lazy(() => import('@/pages/products/CategoriesPage'))
const InventoriesPage = lazy(() => import('@/pages/inventory/InventoriesPage'))

const TABS = [
  { id: 'produits',   label: 'Produits & Services', icon: Package, module: 'products', Component: ProductsPage },
  { id: 'categories', label: 'Catégories',          icon: Layers,  module: 'products', Component: CategoriesPage },
  { id: 'inventaires', label: 'Inventaires',        icon: ClipboardCheck, module: 'products', Component: InventoriesPage },
]

export default function StockPage() {
  return <TabbedPage tabs={TABS} />
}
