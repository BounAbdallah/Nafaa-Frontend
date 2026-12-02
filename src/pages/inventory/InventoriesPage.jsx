import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { ClipboardCheck, Plus, Loader2, X, ChevronLeft, ChevronRight, ChevronRight as Go } from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import { inventoryService } from '@/services/inventoryService'
import { categoryService } from '@/services/categoryService'
import { InventoryStatus, fmtDate } from './inventoryUi'
import StockValuationPanel from './StockValuationPanel'

export default function InventoriesPage() {
  const { can, isAdmin } = useAuthStore()
  const navigate = useNavigate()
  const [list, setList] = useState([])
  const [meta, setMeta] = useState(null)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [showNew, setShowNew] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await inventoryService.getAll({ page })
      setList(res.data.data)
      setMeta(res.data)
    } catch {
      toast.error('Impossible de charger les inventaires.')
    } finally {
      setLoading(false)
    }
  }, [page])

  useEffect(() => { load() }, [load])

  const draft = list.find((i) => i.status === 'draft')

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-display font-black text-navy tracking-tight">Inventaires</h1>
          <p className="text-muted-500 text-sm hidden sm:block">Comptez votre stock réel et corrigez les écarts.</p>
        </div>
        {can('products', 'edit') && (
          draft ? (
            <Link to={`/inventories/${draft.id}`} className="btn-primary flex items-center gap-2 text-sm h-10 px-4 w-fit">
              <ClipboardCheck size={16} /> Reprendre l'inventaire en cours
            </Link>
          ) : (
            <button onClick={() => setShowNew(true)} className="btn-primary flex items-center gap-2 text-sm h-10 px-4 w-fit">
              <Plus size={16} /> Nouvel inventaire
            </button>
          )
        )}
      </div>

      {isAdmin() && <StockValuationPanel />}

      <div className="bg-surface rounded-card shadow-card border border-muted-300 overflow-hidden">
        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-7 h-7 animate-spin text-primary-500" /></div>
        ) : list.length === 0 ? (
          <div className="py-16 flex flex-col items-center text-center px-6">
            <ClipboardCheck size={40} className="mb-3 text-muted-300" />
            <p className="text-sm font-semibold text-navy">Aucun inventaire pour le moment</p>
            <p className="text-xs text-muted-500 mt-1 max-w-sm">
              Lancez un inventaire, comptez ce qui est réellement en rayon, puis validez : Qiwam corrige le stock et garde la trace de chaque écart.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-muted-200">
            {list.map((inv) => (
              <button
                key={inv.id}
                onClick={() => navigate(`/inventories/${inv.id}`)}
                className="w-full text-left px-4 sm:px-6 py-3.5 hover:bg-muted-50 transition-colors flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-navy font-mono">{inv.reference}</span>
                    <InventoryStatus status={inv.status} />
                  </div>
                  <div className="text-[11px] text-muted-500 mt-0.5">
                    {inv.scope === 'category' ? `Catégorie : ${inv.category?.name ?? '—'}` : 'Tout le stock'}
                    {' · '}{fmtDate(inv.created_at)}{inv.user && ` · ${inv.user.name}`}
                  </div>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right">
                    <div className="text-xs font-bold text-navy">{inv.counted_count}/{inv.items_count} comptés</div>
                    <div className={inv.discrepancies_count > 0 ? 'text-[11px] font-semibold text-warning' : 'text-[11px] text-muted-400'}>
                      {inv.discrepancies_count} écart{inv.discrepancies_count > 1 ? 's' : ''}
                    </div>
                  </div>
                  <Go size={16} className="text-muted-300" />
                </div>
              </button>
            ))}
          </div>
        )}

        {meta && meta.last_page > 1 && (
          <div className="p-3 border-t border-muted-300 bg-muted-50/50 flex items-center justify-end gap-2">
            <button disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="p-1.5 rounded-btn border border-muted-300 disabled:opacity-30"><ChevronLeft size={15} /></button>
            <span className="text-xs font-bold text-navy px-2">{page} / {meta.last_page}</span>
            <button disabled={page === meta.last_page} onClick={() => setPage((p) => p + 1)} className="p-1.5 rounded-btn border border-muted-300 disabled:opacity-30"><ChevronRight size={15} /></button>
          </div>
        )}
      </div>

      {showNew && <NewInventoryModal onClose={() => setShowNew(false)} onCreated={(id) => navigate(`/inventories/${id}`)} />}
    </div>
  )
}

function NewInventoryModal({ onClose, onCreated }) {
  const [scope, setScope] = useState('all')
  const [categoryId, setCategoryId] = useState('')
  const [note, setNote] = useState('')
  const [categories, setCategories] = useState([])
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    categoryService.getAll({ per_page: 100 }).then((r) => setCategories(r.data?.categories ?? [])).catch(() => {})
  }, [])

  const submit = async () => {
    if (scope === 'category' && !categoryId) return toast.error('Choisissez une catégorie.')
    setSubmitting(true)
    try {
      const res = await inventoryService.create({ scope, category_id: scope === 'category' ? categoryId : null, note: note || null })
      toast.success('Inventaire lancé')
      onCreated(res.data.id)
    } catch (err) {
      toast.error(err.response?.data?.message || 'Impossible de lancer l\'inventaire.')
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-navy/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-surface w-full sm:max-w-md rounded-t-2xl sm:rounded-modal shadow-2xl">
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-muted-200">
          <h3 className="font-display font-bold text-navy">Nouvel inventaire</h3>
          <button onClick={onClose} className="p-1 text-muted-400 hover:text-navy"><X size={18} /></button>
        </div>
        <div className="p-4 sm:p-5 space-y-4">
          <div className="space-y-2">
            <label className="text-xs font-bold text-muted-700 uppercase">Que voulez-vous compter ?</label>
            <div className="grid grid-cols-2 gap-2">
              {[['all', 'Tout le stock'], ['category', 'Une catégorie']].map(([v, l]) => (
                <button
                  key={v}
                  onClick={() => setScope(v)}
                  className={scope === v
                    ? 'py-2.5 rounded-btn border-2 border-primary-500 bg-primary-50 text-primary-700 text-sm font-bold'
                    : 'py-2.5 rounded-btn border border-muted-300 text-muted-600 text-sm font-semibold hover:border-primary-300'}
                >{l}</button>
              ))}
            </div>
          </div>
          {scope === 'category' && (
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="input-field">
              <option value="">Choisir une catégorie…</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          <div className="space-y-2">
            <label className="text-xs font-bold text-muted-700 uppercase">Note (optionnel)</label>
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex : inventaire de fin de mois" className="input-field" />
          </div>
          <p className="text-[11px] text-muted-500 bg-muted-50 border border-muted-200 rounded-btn p-2.5">
            Qiwam enregistre le stock actuel de chaque produit. Vous saisissez ensuite les quantités réellement comptées,
            puis l'administrateur valide pour corriger le stock.
          </p>
          <button onClick={submit} disabled={submitting} className="btn-primary w-full py-2.5 text-sm font-bold flex items-center justify-center gap-2">
            {submitting && <Loader2 size={16} className="animate-spin" />} Lancer l'inventaire
          </button>
        </div>
      </div>
    </div>
  )
}
