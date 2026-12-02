import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Wallet, Tag, TrendingUp, RefreshCw, AlertTriangle } from 'lucide-react'
import { inventoryService } from '@/services/inventoryService'
import { useCurrency } from '@/utils/currency'
import { cn } from '@/utils/cn'
import { fmtQty } from './inventoryUi'

const REFRESH_MS = 30000

/**
 * Valorisation du stock en temps réel : recalculée toutes les 30 s, au retour sur l'onglet
 * du navigateur et à chaque vente / modification de données dans l'application.
 */
export default function StockValuationPanel() {
  const { format: fmt } = useCurrency()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(false)
  const inFlight = useRef(false)

  const load = useCallback(async () => {
    if (inFlight.current) return
    inFlight.current = true
    setLoading(true)
    try {
      const res = await inventoryService.getValuation()
      setData(res.data)
      setError(false)
    } catch {
      setError(true)
    } finally {
      inFlight.current = false
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
    const timer = setInterval(() => { if (!document.hidden) load() }, REFRESH_MS)
    const onVisible = () => { if (!document.hidden) load() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('qiwam:data-changed', load)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('qiwam:data-changed', load)
    }
  }, [load])

  if (!data) {
    return (
      <div className="card p-4 sm:p-5">
        {error
          ? <p className="text-sm text-danger">Impossible de calculer la valorisation du stock.</p>
          : <div className="h-24 animate-pulse bg-muted-100 rounded-card" />}
      </div>
    )
  }

  const marginPct = data.value_selling > 0 ? (data.potential_margin / data.value_selling) * 100 : 0
  const maxCat = Math.max(1, ...data.by_category.map((c) => c.value_cost))
  const updatedAt = new Date(data.computed_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })

  return (
    <div className="card p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display font-bold text-navy flex items-center gap-2">
          <Wallet size={17} className="text-primary-500" /> Valorisation du stock
        </h2>
        <button onClick={load} className="flex items-center gap-1.5 text-[11px] text-muted-500 hover:text-primary-600" title="Actualiser maintenant">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-60" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-success" />
          </span>
          En direct · {updatedAt}
          <RefreshCw size={12} className={cn(loading && 'animate-spin')} />
        </button>
      </div>

      {/* Indicateurs principaux */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Kpi icon={Wallet} label="Valeur au prix d'achat" value={fmt(data.value_cost)} hint="Ce que vaut votre stock" tone="primary" />
        <Kpi icon={Tag} label="Valeur au prix de vente" value={fmt(data.value_selling)} hint="Si tout est vendu (hors matières)" tone="navy" />
        <Kpi
          icon={TrendingUp}
          label="Marge potentielle"
          value={fmt(data.potential_margin)}
          hint={`${marginPct.toFixed(0)} % du prix de vente`}
          tone={data.potential_margin >= 0 ? 'success' : 'danger'}
        />
      </div>

      {/* Compteurs */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center">
        <Counter label="Articles en stock" value={data.in_stock_count} />
        <Counter label="Unités" value={fmtQty(data.units)} />
        <Counter label="Stock bas" value={data.low_stock_count} warn={data.low_stock_count > 0} />
        <Counter label="Ruptures" value={data.out_of_stock_count} warn={data.out_of_stock_count > 0} />
        <Counter label="Stocks négatifs" value={data.negative_count} danger={data.negative_count > 0} />
        <Counter label="Matières" value={fmt(data.materials_value)} small />
      </div>

      {data.missing_cost_count > 0 && (
        <div className="flex items-start gap-2 p-2.5 rounded-btn bg-amber-50 border border-amber-200 text-xs text-amber-800">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>
            {data.missing_cost_count} article(s) en stock n'ont pas de prix d'achat : ils sont comptés à 0 dans la valeur d'achat.
            Complétez-les dans <Link to="/stock?tab=produits" className="font-semibold underline">Produits</Link>.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Par catégorie */}
        <div>
          <h3 className="text-[11px] font-bold text-muted-500 uppercase tracking-wider mb-2">Par catégorie</h3>
          {data.by_category.length === 0 ? (
            <p className="text-xs text-muted-400">Aucun article en stock.</p>
          ) : (
            <div className="space-y-2">
              {data.by_category.slice(0, 6).map((c) => (
                <div key={c.category}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-navy font-semibold truncate">{c.category} <span className="text-muted-400 font-normal">· {c.products_count}</span></span>
                    <span className="text-navy font-bold shrink-0 ml-2">{fmt(c.value_cost)}</span>
                  </div>
                  <div className="h-1.5 bg-muted-100 rounded-full overflow-hidden">
                    <div className="h-full bg-primary-500 rounded-full transition-all duration-500" style={{ width: `${(c.value_cost / maxCat) * 100}%` }} />
                  </div>
                </div>
              ))}
              {data.by_category.length > 6 && (
                <p className="text-[11px] text-muted-400">+ {data.by_category.length - 6} autre(s) catégorie(s)</p>
              )}
            </div>
          )}
        </div>

        {/* Articles qui pèsent le plus */}
        <div>
          <h3 className="text-[11px] font-bold text-muted-500 uppercase tracking-wider mb-2">Articles qui pèsent le plus</h3>
          {data.top_products.length === 0 ? (
            <p className="text-xs text-muted-400">Aucun article en stock.</p>
          ) : (
            <div className="divide-y divide-muted-100">
              {data.top_products.map((p) => (
                <Link key={p.id} to={`/products/${p.id}`} className="flex items-center justify-between gap-3 py-1.5 hover:bg-muted-50 -mx-1 px-1 rounded">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-navy truncate">{p.name}</div>
                    <div className="text-[10px] text-muted-400">{fmtQty(p.quantity)} {p.unit}</div>
                  </div>
                  <span className="text-xs font-bold text-navy shrink-0">{fmt(p.value_cost)}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

const TONES = {
  primary: 'bg-primary-50 text-primary-600',
  navy:    'bg-muted-100 text-navy',
  success: 'bg-green-50 text-success',
  danger:  'bg-red-50 text-danger',
}

function Kpi({ icon: Icon, label, value, hint, tone }) {
  return (
    <div className="rounded-card border border-muted-200 p-3 sm:p-4 flex items-start gap-3">
      <div className={cn('w-9 h-9 rounded-card flex items-center justify-center shrink-0', TONES[tone])}>
        <Icon size={17} />
      </div>
      <div className="min-w-0">
        <div className="text-[10px] font-bold text-muted-400 uppercase tracking-wider">{label}</div>
        <div className={cn('text-lg sm:text-xl font-display font-black truncate', tone === 'danger' ? 'text-danger' : 'text-navy')}>{value}</div>
        <div className="text-[11px] text-muted-500">{hint}</div>
      </div>
    </div>
  )
}

function Counter({ label, value, warn, danger, small }) {
  return (
    <div className={cn('rounded-btn border px-2 py-2', danger ? 'border-red-200 bg-red-50' : warn ? 'border-amber-200 bg-amber-50' : 'border-muted-200')}>
      <div className={cn(small ? 'text-xs' : 'text-base', 'font-display font-black truncate',
        danger ? 'text-danger' : warn ? 'text-amber-700' : 'text-navy')}>{value}</div>
      <div className="text-[10px] text-muted-500 leading-tight">{label}</div>
    </div>
  )
}
