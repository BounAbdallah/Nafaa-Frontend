import { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import {
  ArrowLeft, Loader2, Search, ScanLine, CheckCircle2, XCircle, AlertTriangle, Save,
} from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import { inventoryService } from '@/services/inventoryService'
import { useCurrency } from '@/utils/currency'
import { confirmDialog } from '@/utils/confirm'
import { cn } from '@/utils/cn'
// Chargé seulement à l'ouverture du scanner (html5-qrcode ≈ 330 Ko)
const BarcodeScanner = lazy(() => import('@/components/BarcodeScanner'))
import { InventoryStatus, fmtDate, fmtQty } from './inventoryUi'

const FILTERS = [
  { id: 'all',       label: 'Tous' },
  { id: 'todo',      label: 'À compter' },
  { id: 'gaps',      label: 'Écarts' },
]

export default function InventoryDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { can, isAdmin } = useAuthStore()
  const { format: fmt } = useCurrency()

  const [inv, setInv] = useState(null)
  const [counts, setCounts] = useState({})   // itemId -> valeur saisie (string)
  const [dirty, setDirty] = useState({})     // itemId -> true si non enregistré
  const [saving, setSaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [scanning, setScanning] = useState(false)
  const [highlight, setHighlight] = useState(null)
  const inputRefs = useRef({})

  const load = useCallback(async () => {
    try {
      const res = await inventoryService.getOne(id)
      setInv(res.data)
      setCounts(Object.fromEntries(res.data.items.map((i) => [i.id, i.counted_quantity ?? ''])))
      setDirty({})
    } catch {
      toast.error('Inventaire introuvable.')
      navigate('/stock?tab=inventaires')
    }
  }, [id, navigate])

  useEffect(() => { load() }, [load])

  const editable = inv?.status === 'draft' && can('products', 'edit')
  const dirtyCount = Object.keys(dirty).length

  const save = useCallback(async () => {
    const ids = Object.keys(dirty)
    if (!ids.length) return true
    setSaving(true)
    try {
      await inventoryService.saveItems(id, ids.map((itemId) => ({
        id: Number(itemId),
        counted_quantity: counts[itemId] === '' ? null : Number(counts[itemId]),
      })))
      setDirty((d) => { const n = { ...d }; ids.forEach((k) => delete n[k]); return n })
      setInv((prev) => prev && ({
        ...prev,
        items: prev.items.map((i) => ids.includes(String(i.id))
          ? { ...i, counted_quantity: counts[i.id] === '' ? null : Number(counts[i.id]) }
          : i),
      }))
      return true
    } catch (err) {
      toast.error(err.response?.data?.message || 'Échec de l\'enregistrement du comptage.')
      return false
    } finally {
      setSaving(false)
    }
  }, [dirty, counts, id])

  // Enregistrement automatique 1,5 s après la dernière saisie
  useEffect(() => {
    if (!dirtyCount) return
    const t = setTimeout(save, 1500)
    return () => clearTimeout(t)
  }, [dirtyCount, counts, save])

  const setCount = (itemId, value) => {
    if (value !== '' && Number(value) < 0) return
    setCounts((c) => ({ ...c, [itemId]: value }))
    setDirty((d) => ({ ...d, [itemId]: true }))
  }

  // Lignes avec la valeur saisie localement (pour un résumé à jour avant enregistrement)
  const rows = useMemo(() => (inv?.items ?? []).map((i) => {
    const raw = counts[i.id]
    const counted = raw === '' || raw === undefined || raw === null ? null : Number(raw)
    return { ...i, counted, gap: counted === null ? null : counted - i.expected_quantity }
  }), [inv, counts])

  const summary = useMemo(() => {
    const counted = rows.filter((r) => r.counted !== null)
    return {
      total: rows.length,
      counted: counted.length,
      gaps: counted.filter((r) => r.gap !== 0).length,
      value: counted.reduce((s, r) => s + r.gap * (r.unit_cost || 0), 0),
      movedDuringCount: counted.filter((r) => r.current_stock !== null && r.current_stock !== r.expected_quantity),
    }
  }, [rows])

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter((r) => {
      if (filter === 'todo' && r.counted !== null) return false
      if (filter === 'gaps' && (r.gap === null || r.gap === 0)) return false
      if (!q) return true
      return (r.name || '').toLowerCase().includes(q) || (r.sku || '').toLowerCase().includes(q)
    })
  }, [rows, filter, search])

  const handleScan = (code) => {
    setScanning(false)
    const row = rows.find((r) => r.sku && r.sku.toLowerCase() === String(code).trim().toLowerCase())
    if (!row) return toast.error(`Aucun produit de cet inventaire avec le code ${code}`)
    setFilter('all')
    setSearch('')
    setHighlight(row.id)
    setTimeout(() => {
      const el = inputRefs.current[row.id]
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      el?.focus()
      el?.select()
    }, 50)
  }

  const handleValidate = async () => {
    if (!(await save())) return
    if (summary.counted === 0) return toast.error('Saisissez au moins une quantité comptée.')

    const moved = summary.movedDuringCount.length
    const ok = await confirmDialog({
      title: 'Valider l\'inventaire ?',
      text: `${summary.counted} produit(s) compté(s), ${summary.gaps} écart(s) (${fmt(summary.value)}). `
        + 'Le stock des produits comptés sera remplacé par les quantités saisies. Les produits non comptés ne changent pas.'
        + (moved ? ` Attention : ${moved} produit(s) ont bougé pendant le comptage (ventes, réceptions…).` : ''),
      confirmText: 'Valider et corriger le stock',
      type: moved ? 'warning' : 'info',
    })
    if (!ok) return
    setBusy(true)
    try {
      const res = await inventoryService.validate(id)
      toast.success(res.message)
      load()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Échec de la validation.')
    } finally {
      setBusy(false)
    }
  }

  const handleCancel = async () => {
    const ok = await confirmDialog({
      title: 'Annuler cet inventaire ?',
      text: 'Les comptages saisis seront abandonnés. Le stock ne sera pas modifié.',
      confirmText: 'Annuler l\'inventaire',
      cancelText: 'Retour',
    })
    if (!ok) return
    setBusy(true)
    try {
      await inventoryService.cancel(id)
      toast.success('Inventaire annulé')
      load()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Échec de l\'annulation.')
    } finally {
      setBusy(false)
    }
  }

  if (!inv) return <div className="flex justify-center py-24"><Loader2 className="w-10 h-10 animate-spin text-primary-500" /></div>

  const isValidated = inv.status === 'validated'

  return (
    <div className="space-y-4 sm:space-y-5 pb-24 sm:pb-6">
      {/* En-tête */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link to="/stock?tab=inventaires" className="p-2 text-muted-500 hover:text-navy hover:bg-surface rounded-btn shrink-0">
            <ArrowLeft size={20} />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-display font-black text-navy font-mono">{inv.reference}</h1>
              <InventoryStatus status={inv.status} />
            </div>
            <p className="text-[11px] text-muted-500">
              {inv.scope === 'category' ? `Catégorie : ${inv.category?.name ?? '—'}` : 'Tout le stock'}
              {' · '}Lancé le {fmtDate(inv.created_at)}{inv.user && ` par ${inv.user}`}
              {isValidated && ` · Validé le ${fmtDate(inv.validated_at)}${inv.validator ? ` par ${inv.validator}` : ''}`}
            </p>
          </div>
        </div>
        {inv.status === 'draft' && isAdmin() && (
          <div className="hidden sm:flex gap-2 shrink-0">
            <button onClick={handleCancel} disabled={busy} className="btn-secondary text-danger hover:bg-red-50 text-sm px-4">Annuler</button>
            <button onClick={handleValidate} disabled={busy || saving} className="btn-primary text-sm px-4 flex items-center gap-2">
              {busy ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />} Valider l'inventaire
            </button>
          </div>
        )}
      </div>

      {inv.note && <p className="text-xs text-muted-600 bg-muted-50 border border-muted-200 rounded-btn px-3 py-2">{inv.note}</p>}

      {/* Résumé */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <SummaryCard label="Comptés" value={`${summary.counted} / ${summary.total}`}>
          <div className="h-1.5 bg-muted-100 rounded-full mt-2 overflow-hidden">
            <div className="h-full bg-primary-500 rounded-full transition-all" style={{ width: `${summary.total ? (summary.counted / summary.total) * 100 : 0}%` }} />
          </div>
        </SummaryCard>
        <SummaryCard label="Écarts" value={summary.gaps} className={summary.gaps ? 'text-warning' : ''} />
        <SummaryCard label="Valeur des écarts" value={fmt(summary.value)} className={summary.value < 0 ? 'text-danger' : summary.value > 0 ? 'text-success' : ''} />
        <SummaryCard label="Enregistrement" value={saving ? 'En cours…' : dirtyCount ? `${dirtyCount} non enregistré(s)` : 'À jour'} small />
      </div>

      {editable && summary.movedDuringCount.length > 0 && (
        <div className="flex items-start gap-2 p-3 rounded-card bg-amber-50 border border-amber-200 text-xs text-amber-800">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>
            {summary.movedDuringCount.length} produit(s) compté(s) ont bougé depuis le lancement (ventes, réceptions…).
            À la validation, leur stock deviendra exactement la quantité comptée : vérifiez que vos comptages tiennent compte de ces mouvements.
          </span>
        </div>
      )}

      {/* Filtres */}
      <div className="bg-surface rounded-card shadow-card border border-muted-300 overflow-hidden">
        <div className="p-3 sm:p-4 border-b border-muted-300 bg-muted-50/50 flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-400" size={16} />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un produit ou un code…" className="input-field pl-9 text-sm h-10 w-full" />
          </div>
          <div className="flex gap-2">
            <div className="flex gap-1 p-1 bg-muted-100 rounded-btn flex-1 sm:flex-none">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFilter(f.id)}
                  className={cn('flex-1 sm:flex-none px-3 py-1.5 rounded-btn text-xs font-semibold transition-all',
                    filter === f.id ? 'bg-surface text-primary-600 shadow-sm' : 'text-muted-500 hover:text-navy')}
                >{f.label}</button>
              ))}
            </div>
            {editable && (
              <button onClick={() => setScanning(true)} className="btn-secondary h-10 px-3 flex items-center gap-1.5 text-sm" title="Scanner un code-barres">
                <ScanLine size={16} /><span className="hidden sm:inline">Scanner</span>
              </button>
            )}
          </div>
        </div>

        {/* En-têtes colonnes (sm+) */}
        <div className="hidden sm:grid grid-cols-12 gap-3 px-6 py-2.5 bg-muted-50 text-[11px] uppercase tracking-wider font-bold text-muted-600 border-b border-muted-200">
          <div className="col-span-5">Produit</div>
          <div className="col-span-2 text-right">Stock attendu</div>
          <div className="col-span-3 text-right">{isValidated ? 'Compté' : 'Quantité comptée'}</div>
          <div className="col-span-2 text-right">Écart</div>
        </div>

        <div className="divide-y divide-muted-100">
          {visible.length === 0 && (
            <p className="py-12 text-center text-sm text-muted-400">Aucun produit dans cette vue.</p>
          )}
          {visible.map((r) => (
            <div
              key={r.id}
              className={cn('grid grid-cols-12 gap-3 items-center px-4 sm:px-6 py-3 transition-colors',
                highlight === r.id && 'bg-primary-50/70', dirty[r.id] && 'bg-amber-50/40')}
            >
              <div className="col-span-12 sm:col-span-5 min-w-0">
                <div className="text-sm font-semibold text-navy truncate">{r.name}</div>
                <div className="text-[11px] text-muted-400 truncate">
                  {r.sku && <span className="font-mono">{r.sku}</span>}{r.sku && r.category && ' · '}{r.category}
                </div>
              </div>
              <div className="col-span-4 sm:col-span-2 sm:text-right">
                <div className="sm:hidden text-[10px] text-muted-400 uppercase font-bold">Attendu</div>
                <div className="text-sm text-muted-600">{fmtQty(r.expected_quantity)} <span className="text-[11px] text-muted-400">{r.unit}</span></div>
              </div>
              <div className="col-span-5 sm:col-span-3 sm:flex sm:justify-end">
                {editable ? (
                  <input
                    ref={(el) => { inputRefs.current[r.id] = el }}
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="any"
                    value={counts[r.id] ?? ''}
                    onChange={(e) => setCount(r.id, e.target.value)}
                    onFocus={() => setHighlight(r.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const idx = visible.findIndex((v) => v.id === r.id)
                        inputRefs.current[visible[idx + 1]?.id]?.focus()
                      }
                    }}
                    placeholder="—"
                    className="input-field h-9 text-right font-bold text-navy w-full sm:w-32"
                  />
                ) : (
                  <div className="text-sm font-bold text-navy sm:text-right">
                    <div className="sm:hidden text-[10px] text-muted-400 uppercase font-bold">Compté</div>
                    {r.counted === null ? <span className="text-muted-300">Non compté</span> : fmtQty(r.counted)}
                  </div>
                )}
              </div>
              <div className="col-span-3 sm:col-span-2 text-right">
                {r.gap === null ? (
                  <span className="text-xs text-muted-300">—</span>
                ) : r.gap === 0 ? (
                  <span className="text-xs font-semibold text-success">OK</span>
                ) : (
                  <span className={cn('text-sm font-black', r.gap < 0 ? 'text-danger' : 'text-success')}>
                    {r.gap > 0 ? '+' : ''}{fmtQty(r.gap)}
                  </span>
                )}
                {isValidated && r.adjustment !== null && r.adjustment !== r.gap && (
                  <div className="text-[10px] text-muted-400">ajusté {r.adjustment > 0 ? '+' : ''}{fmtQty(r.adjustment)}</div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Barre d'actions mobile */}
      {inv.status === 'draft' && (
        <div className="sm:hidden fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-muted-200 p-3 flex gap-2 shadow-2xl">
          {editable && (
            <button onClick={save} disabled={saving || !dirtyCount} className="btn-secondary flex-1 py-2.5 text-sm flex items-center justify-center gap-1.5">
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Enregistrer
            </button>
          )}
          {isAdmin() && (
            <>
              <button onClick={handleCancel} disabled={busy} className="btn-secondary px-3 text-danger"><XCircle size={18} /></button>
              <button onClick={handleValidate} disabled={busy || saving} className="btn-primary flex-1 py-2.5 text-sm flex items-center justify-center gap-1.5">
                <CheckCircle2 size={15} /> Valider
              </button>
            </>
          )}
        </div>
      )}

      {scanning && (
        <Suspense fallback={null}>
          <BarcodeScanner onScan={handleScan} onClose={() => setScanning(false)} />
        </Suspense>
      )}
    </div>
  )
}

function SummaryCard({ label, value, className, small, children }) {
  return (
    <div className="bg-surface rounded-card border border-muted-300 shadow-card p-3 sm:p-4">
      <div className="text-[10px] font-bold text-muted-400 uppercase tracking-wider">{label}</div>
      <div className={cn(small ? 'text-sm' : 'text-lg sm:text-xl', 'font-display font-black text-navy mt-0.5', className)}>{value}</div>
      {children}
    </div>
  )
}
