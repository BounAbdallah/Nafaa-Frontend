import { Suspense } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import { canAccessModule } from '@/utils/modulePermissions'
import { cn } from '@/utils/cn'

/**
 * Page à onglets regroupant plusieurs pages existantes.
 * tabs : [{ id, label, icon, module, action?, Component }] — l'onglet actif est dans ?tab=…
 * Seuls les onglets dont le module (et l'action éventuelle) est accessible sont affichés.
 */
export default function TabbedPage({ tabs: allTabs }) {
  const { user, can } = useAuthStore()
  const [searchParams, setSearchParams] = useSearchParams()

  const tabs = allTabs.filter((t) => canAccessModule(user, t.module) && (!t.action || can(t.module, t.action)))
  if (tabs.length === 0) return <Navigate to="/dashboard" replace />

  const active = tabs.find((t) => t.id === searchParams.get('tab')) || tabs[0]
  const ActiveComponent = active.Component

  return (
    <div className="space-y-4">
      {tabs.length > 1 && (
        <div className="flex gap-1 p-1 bg-muted-100 rounded-btn w-full sm:w-fit overflow-x-auto">
          {tabs.map((t) => {
            const Icon = t.icon
            const isActive = t.id === active.id
            return (
              <button
                key={t.id}
                onClick={() => setSearchParams({ tab: t.id }, { replace: true })}
                className={cn(
                  'flex-1 sm:flex-none flex items-center justify-center gap-2 px-3 sm:px-4 py-2 rounded-btn text-sm whitespace-nowrap font-display font-semibold transition-all',
                  isActive ? 'bg-surface text-primary-600 shadow-sm' : 'text-muted-500 hover:text-navy'
                )}
              >
                <Icon size={16} />
                {t.label}
              </button>
            )
          })}
        </div>
      )}

      <Suspense fallback={<div className="flex justify-center py-24"><Loader2 className="w-8 h-8 animate-spin text-primary-500" /></div>}>
        <ActiveComponent key={active.id} />
      </Suspense>
    </div>
  )
}
