import { cn } from '@/utils/cn'

export const fmtQty = (n) => Number(n || 0).toLocaleString('fr-FR', { maximumFractionDigits: 3 })
export const fmtDate = (d) => d ? new Date(d).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'

const STATUS = {
  draft:     { label: 'En cours',  cls: 'bg-blue-50 text-blue-700 border-blue-200' },
  validated: { label: 'Validé',    cls: 'bg-green-50 text-success border-green-200' },
  cancelled: { label: 'Annulé',    cls: 'bg-muted-100 text-muted-500 border-muted-200' },
}

export function InventoryStatus({ status }) {
  const s = STATUS[status] || STATUS.draft
  return <span className={cn('px-2 py-0.5 rounded-badge text-[11px] font-bold border whitespace-nowrap', s.cls)}>{s.label}</span>
}
