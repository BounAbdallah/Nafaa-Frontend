import { useEffect, useRef, useState, lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  Search, Loader2, Plus, Minus, Trash2, User, X, CheckCircle2, Download, Share2, ShoppingCart, ScanLine,
} from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import { productService } from '@/services/productService'
import { customerService } from '@/services/customerService'
import { orderService } from '@/services/orderService'
import { hasFeature } from '@/utils/modulePermissions'
import { useCurrency } from '@/utils/currency'
import { cn } from '@/utils/cn'
// Chargé seulement à l'ouverture du scanner (html5-qrcode ≈ 330 Ko)
const BarcodeScanner = lazy(() => import('@/components/BarcodeScanner'))

const METHODS = [
  { id: 'cash',         label: 'Espèces' },
  { id: 'wave',         label: 'Wave' },
  { id: 'orange_money', label: 'Orange Money' },
  { id: 'card',         label: 'Carte bancaire' },
]

/** Recherche serveur avec délai (évite une requête par frappe). */
function useDebouncedSearch(query, fetcher, delay = 300) {
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    const q = query.trim()
    if (!q) { setResults([]); return }
    let cancelled = false
    setLoading(true)
    const t = setTimeout(() => {
      fetcher(q)
        .then((r) => !cancelled && setResults(r))
        .catch(() => !cancelled && setResults([]))
        .finally(() => !cancelled && setLoading(false))
    }, delay)
    return () => { cancelled = true; clearTimeout(t) }
  }, [query]) // eslint-disable-line react-hooks/exhaustive-deps
  return { results, loading }
}

/**
 * Formulaire de vente simplifié (sans images) : recherche produit, quantités,
 * client, mode de paiement. Même enregistrement que la caisse (POST /orders).
 */
export default function QuickSalePage() {
  const user = useAuthStore((s) => s.user)
  const { format: fmt } = useCurrency()
  const [, setSearchParams] = useSearchParams()
  const creditEnabled = hasFeature(user, 'credit')

  const [cart, setCart] = useState([])
  const [productQuery, setProductQuery] = useState('')
  const [customer, setCustomer] = useState(null)
  const [customerQuery, setCustomerQuery] = useState('')
  const [mode, setMode] = useState('cash')          // cash | credit | deposit
  const [method, setMethod] = useState('cash')
  const [received, setReceived] = useState('')
  const [dueDate, setDueDate] = useState('')
  const [discount, setDiscount] = useState('')
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [done, setDone] = useState(null)            // commande créée
  const [scanning, setScanning] = useState(false)
  const productInputRef = useRef(null)

  const { results: products, loading: searchingProducts } = useDebouncedSearch(productQuery, (q) =>
    productService.getAll({ search: q, per_page: 8, exclude_type: 'material' }).then((r) => r.data.products ?? []))
  const { results: customers, loading: searchingCustomers } = useDebouncedSearch(customerQuery, (q) =>
    customerService.getAll({ search: q, per_page: 6 }).then((r) => r.data.customers ?? []))

  // ── Totaux (même calcul que la caisse) ──
  const subtotal = cart.reduce((s, l) => s + l.price * l.quantity, 0)
  const discountAmt = Math.min(Math.max(0, Number(discount) || 0), subtotal)
  const subtotalHt = subtotal - discountAmt
  const vatRate = customer?.vat_rate != null ? Number(customer.vat_rate) : Number(user?.tenant?.default_vat_rate ?? 0)
  const vatAmount = vatRate > 0 ? Math.round(subtotalHt * (vatRate / 100)) : 0
  const total = subtotalHt + vatAmount

  const receivedAmt = received === '' ? total : Number(received) || 0
  const change = Math.max(0, receivedAmt - total)
  const deposit = Number(customer?.deposit ?? 0)

  const addProduct = (p) => {
    const isService = p.type === 'service'
    setCart((prev) => {
      const existing = prev.find((l) => l.id === p.id)
      if (existing) {
        if (!isService && existing.quantity + 1 > p.stock_quantity) { toast.error('Stock insuffisant'); return prev }
        return prev.map((l) => (l.id === p.id ? { ...l, quantity: l.quantity + 1 } : l))
      }
      if (!isService && p.stock_quantity <= 0) { toast.error(`« ${p.name} » est en rupture de stock`); return prev }
      return [...prev, {
        id: p.id, name: p.name, sku: p.sku, unit: p.unit, price: Number(p.selling_price) || 0,
        minPrice: Number(p.min_price) || 0, stock: isService ? Infinity : p.stock_quantity, quantity: 1,
      }]
    })
    setProductQuery('')
    productInputRef.current?.focus()
  }

  const setQty = (id, qty) => setCart((prev) => prev.map((l) => {
    if (l.id !== id) return l
    const q = Math.max(1, Number(qty) || 1)
    if (q > l.stock) { toast.error('Stock insuffisant'); return { ...l, quantity: l.stock } }
    return { ...l, quantity: q }
  }))

  const setPrice = (id, value) => setCart((prev) => prev.map((l) => (l.id === id ? { ...l, price: value === '' ? '' : Number(value) } : l)))

  const handleScan = async (code) => {
    setScanning(false)
    try {
      const res = await productService.getAll({ search: code, per_page: 5, exclude_type: 'material' })
      const list = res.data.products ?? []
      const match = list.find((p) => p.sku?.toLowerCase() === String(code).toLowerCase()) || (list.length === 1 ? list[0] : null)
      if (match) addProduct(match)
      else toast.error(`Aucun produit pour le code ${code}`)
    } catch {
      toast.error('Recherche impossible')
    }
  }

  const reset = () => {
    setCart([]); setCustomer(null); setMode('cash'); setMethod('cash'); setReceived('')
    setDueDate(''); setDiscount(''); setNotes(''); setDone(null)
  }

  const canSubmit = (() => {
    if (!cart.length || cart.some((l) => l.price === '' || l.price < 0)) return false
    if (mode === 'cash') return receivedAmt >= total
    if (mode === 'credit') return !!customer
    if (mode === 'deposit') return !!customer && deposit >= total
    return false
  })()

  const submit = async () => {
    const tooLow = cart.find((l) => l.minPrice > 0 && l.price < l.minPrice)
    if (tooLow) return toast.error(`Prix trop bas pour « ${tooLow.name} » (minimum ${fmt(tooLow.minPrice)})`)
    setSubmitting(true)
    try {
      const paid = mode === 'deposit' ? 0 : mode === 'credit' ? Math.min(Number(received) || 0, total) : receivedAmt
      const res = await orderService.create({
        customer_id: customer?.id,
        payment_mode: mode,
        due_date: mode === 'credit' && dueDate ? dueDate : null,
        payments: paid > 0 ? [{ method, amount: paid, reference: '' }] : [],
        items: cart.map((l) => ({ product_id: l.id, quantity: l.quantity, unit_price: l.price })),
        discount_amount: discountAmt > 0 ? discountAmt : undefined,
        vat_rate: vatRate > 0 ? vatRate : undefined,
        notes: notes || undefined,
      })
      const order = res.data?.order ?? null
      window.dispatchEvent(new CustomEvent('qiwam:data-changed'))
      setDone({ order, change: mode === 'cash' ? change : 0 })
    } catch (err) {
      toast.error(err.response?.data?.message || 'Erreur lors de l\'enregistrement de la vente')
    } finally {
      setSubmitting(false)
    }
  }

  // ── Vente enregistrée ──
  if (done) {
    const { order } = done
    return (
      <div className="max-w-lg mx-auto bg-surface rounded-card shadow-card border border-muted-300 p-6 sm:p-8 text-center space-y-4">
        <div className="w-14 h-14 rounded-full bg-green-100 text-success flex items-center justify-center mx-auto">
          <CheckCircle2 size={30} />
        </div>
        <div>
          <h2 className="text-lg font-display font-black text-navy">Vente enregistrée</h2>
          <p className="text-sm text-muted-500 font-mono">{order?.reference}</p>
        </div>
        <div className="text-2xl font-display font-black text-navy">{fmt(order?.total_amount ?? total)}</div>
        {done.change > 0 && <p className="text-sm font-semibold text-success">Monnaie à rendre : {fmt(done.change)}</p>}
        {order?.id && (
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => orderService.downloadInvoice(order.id, order.reference).catch(() => toast.error('Téléchargement impossible'))} className="btn-secondary py-2.5 text-sm flex items-center justify-center gap-2">
              <Download size={15} /> Facture
            </button>
            <button onClick={() => orderService.shareInvoice(order.id, order.reference).catch(() => toast.error('Partage impossible'))} className="btn-secondary py-2.5 text-sm flex items-center justify-center gap-2">
              <Share2 size={15} /> Partager
            </button>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-muted-100">
          <button onClick={() => setSearchParams({ tab: 'ventes' }, { replace: true })} className="btn-secondary py-2.5 text-sm">Voir les ventes</button>
          <button onClick={reset} className="btn-primary py-2.5 text-sm flex items-center justify-center gap-2"><Plus size={15} /> Nouvelle vente</button>
        </div>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* ── Articles ── */}
      <div className="lg:col-span-2 space-y-4">
        <div className="bg-surface rounded-card shadow-card border border-muted-300">
          <div className="p-3 sm:p-4 border-b border-muted-200 flex gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-400" size={16} />
              <input
                ref={productInputRef}
                autoFocus
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && products[0]) addProduct(products[0]) }}
                placeholder="Rechercher un produit (nom ou code)…"
                className="input-field pl-9 h-10 text-sm w-full"
              />
              {productQuery.trim() && (
                <div className="absolute z-20 left-0 right-0 mt-1 bg-surface border border-muted-300 rounded-card shadow-xl max-h-80 overflow-y-auto">
                  {searchingProducts && products.length === 0 ? (
                    <div className="flex justify-center py-4"><Loader2 size={18} className="animate-spin text-muted-300" /></div>
                  ) : products.length === 0 ? (
                    <p className="px-4 py-3 text-sm text-muted-400">Aucun produit trouvé</p>
                  ) : products.map((p) => {
                    const out = p.type !== 'service' && p.stock_quantity <= 0
                    return (
                      <button
                        key={p.id}
                        onClick={() => addProduct(p)}
                        disabled={out}
                        className="w-full text-left px-4 py-2.5 hover:bg-primary-50 disabled:opacity-40 disabled:hover:bg-transparent flex items-center justify-between gap-3 border-b border-muted-100 last:border-0"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-navy truncate">{p.name}</div>
                          <div className="text-[11px] text-muted-400">
                            {p.sku && <span className="font-mono">{p.sku} · </span>}
                            {p.type === 'service' ? 'Service' : out ? 'Rupture de stock' : `Stock : ${p.stock_quantity} ${p.unit ?? ''}`}
                          </div>
                        </div>
                        <span className="text-sm font-bold text-navy shrink-0">{fmt(p.selling_price)}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
            <button onClick={() => setScanning(true)} className="btn-secondary h-10 px-3 flex items-center gap-1.5 text-sm" title="Scanner un code-barres">
              <ScanLine size={16} /><span className="hidden sm:inline">Scanner</span>
            </button>
          </div>

          {cart.length === 0 ? (
            <div className="py-14 flex flex-col items-center text-muted-400">
              <ShoppingCart size={34} className="mb-2 text-muted-300" />
              <p className="text-sm">Recherchez un produit pour l'ajouter à la vente</p>
            </div>
          ) : (
            <div className="divide-y divide-muted-100">
              {cart.map((l) => (
                <div key={l.id} className="px-3 sm:px-4 py-3 grid grid-cols-12 gap-2 items-center">
                  <div className="col-span-12 sm:col-span-5 min-w-0">
                    <div className="text-sm font-semibold text-navy truncate">{l.name}</div>
                    {l.sku && <div className="text-[11px] text-muted-400 font-mono">{l.sku}</div>}
                  </div>
                  <div className="col-span-5 sm:col-span-3 flex items-center gap-1">
                    <button onClick={() => setQty(l.id, l.quantity - 1)} className="p-1.5 rounded-btn border border-muted-300 hover:bg-muted-50"><Minus size={13} /></button>
                    <input
                      type="number" min="1" value={l.quantity}
                      onChange={(e) => setQty(l.id, e.target.value)}
                      className="input-field h-8 w-14 text-center text-sm font-bold px-1"
                    />
                    <button onClick={() => setQty(l.id, l.quantity + 1)} className="p-1.5 rounded-btn border border-muted-300 hover:bg-muted-50"><Plus size={13} /></button>
                  </div>
                  <div className="col-span-4 sm:col-span-2">
                    <input
                      type="number" min="0" value={l.price}
                      onChange={(e) => setPrice(l.id, e.target.value)}
                      title="Prix unitaire"
                      className="input-field h-8 text-right text-sm px-2"
                    />
                  </div>
                  <div className="col-span-3 sm:col-span-2 flex items-center justify-end gap-1.5">
                    <span className="text-sm font-black text-navy whitespace-nowrap">{fmt((Number(l.price) || 0) * l.quantity)}</span>
                    <button onClick={() => setCart((prev) => prev.filter((x) => x.id !== l.id))} className="p-1 text-muted-400 hover:text-danger"><Trash2 size={14} /></button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Client & paiement ── */}
      <div className="space-y-4">
        <div className="bg-surface rounded-card shadow-card border border-muted-300 p-4 space-y-3">
          <h3 className="text-xs font-bold text-muted-700 uppercase">Client</h3>
          {customer ? (
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-btn bg-primary-50 border border-primary-100">
              <div className="min-w-0">
                <div className="text-sm font-bold text-navy truncate">{customer.name}</div>
                <div className="text-[11px] text-muted-500">
                  {customer.phone || customer.email || ''}
                  {Number(customer.debt) > 0 && <span className="text-danger font-semibold"> · doit {fmt(customer.debt)}</span>}
                  {deposit > 0 && <span className="text-success font-semibold"> · avance {fmt(deposit)}</span>}
                </div>
              </div>
              <button onClick={() => { setCustomer(null); if (mode !== 'cash') setMode('cash') }} className="p-1 text-muted-400 hover:text-navy"><X size={16} /></button>
            </div>
          ) : (
            <div className="relative">
              <User className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-400" size={15} />
              <input
                value={customerQuery}
                onChange={(e) => setCustomerQuery(e.target.value)}
                placeholder="Client de passage — rechercher un client…"
                className="input-field pl-9 h-10 text-sm w-full"
              />
              {customerQuery.trim() && (
                <div className="absolute z-20 left-0 right-0 mt-1 bg-surface border border-muted-300 rounded-card shadow-xl max-h-64 overflow-y-auto">
                  {searchingCustomers && customers.length === 0 ? (
                    <div className="flex justify-center py-3"><Loader2 size={16} className="animate-spin text-muted-300" /></div>
                  ) : customers.length === 0 ? (
                    <p className="px-4 py-3 text-sm text-muted-400">Aucun client trouvé</p>
                  ) : customers.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => { setCustomer(c); setCustomerQuery('') }}
                      className="w-full text-left px-4 py-2 hover:bg-primary-50 border-b border-muted-100 last:border-0"
                    >
                      <div className="text-sm font-semibold text-navy">{c.name}</div>
                      <div className="text-[11px] text-muted-400">{c.phone || c.email || ''}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="bg-surface rounded-card shadow-card border border-muted-300 p-4 space-y-3">
          <h3 className="text-xs font-bold text-muted-700 uppercase">Paiement</h3>

          {creditEnabled && (
            <div className="grid grid-cols-3 gap-1 p-1 bg-muted-100 rounded-btn">
              {[['cash', 'Comptant'], ['credit', 'Crédit'], ['deposit', 'Avance']].map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setMode(id)}
                  className={cn('py-1.5 rounded-btn text-xs font-semibold transition-all',
                    mode === id ? 'bg-surface text-primary-600 shadow-sm' : 'text-muted-500 hover:text-navy')}
                >{label}</button>
              ))}
            </div>
          )}

          {mode !== 'cash' && !customer && (
            <p className="text-[11px] text-warning font-semibold">Choisissez un client pour une vente {mode === 'credit' ? 'à crédit' : 'sur avance'}.</p>
          )}

          {mode !== 'deposit' && (
            <div className="grid grid-cols-2 gap-2">
              <select value={method} onChange={(e) => setMethod(e.target.value)} className="input-field h-10 text-sm">
                {METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              <input
                type="number" min="0" value={received}
                onChange={(e) => setReceived(e.target.value)}
                placeholder={mode === 'credit' ? 'Acompte (0)' : `Reçu (${Math.round(total)})`}
                className="input-field h-10 text-sm text-right"
              />
            </div>
          )}

          {mode === 'credit' && (
            <div className="space-y-1">
              <label className="text-[11px] text-muted-500">Échéance (optionnel)</label>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="input-field h-10 text-sm" />
            </div>
          )}
          {mode === 'deposit' && customer && (
            <p className={cn('text-xs font-semibold', deposit >= total ? 'text-success' : 'text-danger')}>
              Avance disponible : {fmt(deposit)}{deposit < total && ' — insuffisante'}
            </p>
          )}

          <div className="grid grid-cols-2 gap-2">
            <input type="number" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="Remise" className="input-field h-10 text-sm text-right" />
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Note" className="input-field h-10 text-sm" />
          </div>

          <div className="pt-3 border-t border-muted-100 space-y-1.5 text-sm">
            <Row label="Sous-total" value={fmt(subtotal)} />
            {discountAmt > 0 && <Row label="Remise" value={`− ${fmt(discountAmt)}`} />}
            {vatAmount > 0 && <Row label={`TVA (${vatRate} %)`} value={fmt(vatAmount)} />}
            <div className="flex justify-between items-baseline pt-1">
              <span className="font-bold text-navy">Total</span>
              <span className="text-xl font-display font-black text-navy">{fmt(total)}</span>
            </div>
            {mode === 'cash' && change > 0 && <Row label="Monnaie à rendre" value={fmt(change)} className="text-success font-semibold" />}
            {mode === 'credit' && <Row label="Reste dû (crédit)" value={fmt(Math.max(0, total - (Number(received) || 0)))} className="text-danger font-semibold" />}
          </div>

          <button onClick={submit} disabled={!canSubmit || submitting} className="btn-primary w-full py-3 text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-50">
            {submitting ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
            Enregistrer la vente
          </button>
        </div>
      </div>

      {scanning && (
        <Suspense fallback={null}>
          <BarcodeScanner onScan={handleScan} onClose={() => setScanning(false)} />
        </Suspense>
      )}
    </div>
  )
}

function Row({ label, value, className }) {
  return (
    <div className={cn('flex justify-between text-muted-600', className)}>
      <span>{label}</span><span>{value}</span>
    </div>
  )
}
