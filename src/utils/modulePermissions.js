/**
 * MODULE PERMISSIONS — Source de vérité unique pour les accès par profil.
 *
 * Chaque clé correspond à un `profile_type` de Tenant.
 * Les valeurs sont les identifiants de modules autorisés.
 *
 * Pour ajouter un nouveau profil ou changer les droits, modifier ce fichier.
 */

export const MODULE_IDS = {
  DASHBOARD:       'dashboard',
  POS:             'pos',
  PRODUCTS:        'products',
  CUSTOMERS:       'customers',
  ORDERS:          'orders',
  SUPPLIERS:       'suppliers',
  PURCHASE_ORDERS: 'purchase-orders',
  EXPENSES:        'expenses',
  REPORTS:         'reports',
  TEAM:            'team',
  PRODUCTION:      'production',
  PRESTATEUR:      'prestateur',
  SETTINGS:        'settings',
}

// ─── Matrice par profile_type ────────────────────────────────────────────────

const FULL_ACCESS = Object.values(MODULE_IDS)

export const MODULE_PERMISSIONS = {
  /**
   * Fabricant / Artisan
   * Accès complet : vente + production (fournisseurs, commandes fournisseurs, dépenses)
   */
  manufacturer: FULL_ACCESS,

  /**
   * Revendeur (Vendeur)
   * Outils de vente uniquement — pas de fabrication/approvisionnement
   */
  reseller: [
    MODULE_IDS.DASHBOARD,
    MODULE_IDS.POS,
    MODULE_IDS.PRODUCTS,
    MODULE_IDS.CUSTOMERS,
    MODULE_IDS.ORDERS,
    MODULE_IDS.SUPPLIERS,
    MODULE_IDS.PURCHASE_ORDERS,
    MODULE_IDS.EXPENSES,
    MODULE_IDS.REPORTS,
    MODULE_IDS.TEAM,
    MODULE_IDS.SETTINGS,
  ],

  /**
   * Grossiste / Semi-grossiste
   * Vente en volume — accès similaire au revendeur
   */
  wholesaler: [
    MODULE_IDS.DASHBOARD,
    MODULE_IDS.POS,
    MODULE_IDS.PRODUCTS,
    MODULE_IDS.CUSTOMERS,
    MODULE_IDS.ORDERS,
    MODULE_IDS.SUPPLIERS,
    MODULE_IDS.PURCHASE_ORDERS,
    MODULE_IDS.EXPENSES,
    MODULE_IDS.REPORTS,
    MODULE_IDS.TEAM,
    MODULE_IDS.SETTINGS,
  ],

  /**
   * Prestataire de services
   * Module Prestateur complet : RDV, devis, factures, contrats + clients + dépenses
   */
  service_provider: [
    MODULE_IDS.DASHBOARD,
    MODULE_IDS.PRODUCTS,
    MODULE_IDS.CUSTOMERS,
    MODULE_IDS.ORDERS,
    MODULE_IDS.EXPENSES,
    MODULE_IDS.PRESTATEUR,
    MODULE_IDS.REPORTS,
    MODULE_IDS.TEAM,
    MODULE_IDS.SETTINGS,
  ],
}

// Tous les profils ont accès au module prestateur (optionnel selon abonnement)
Object.keys(MODULE_PERMISSIONS).forEach(profile => {
  if (!MODULE_PERMISSIONS[profile].includes(MODULE_IDS.PRESTATEUR)) {
    MODULE_PERMISSIONS[profile].push(MODULE_IDS.PRESTATEUR)
  }
})

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Retourne la liste des modules autorisés pour un profil donné.
 */
export function getAllowedModules(profileType) {
  return MODULE_PERMISSIONS[profileType] ?? FULL_ACCESS
}

// Modules de base, toujours présents quel que soit le pack
const CORE_MODULES = ['dashboard', 'settings']

/**
 * Modules auxquels l'espace a droit (pack ou réglage du Super Admin).
 * Source : tenant.enabled_modules calculé par l'API (réglage admin > pack).
 * Sans pack ni réglage : modules du profil, le module Prestateur restant
 * réservé aux prestataires.
 */
export function getTenantModules(tenant) {
  const explicit = tenant?.enabled_modules ?? tenant?.settings?.enabled_modules
  if (Array.isArray(explicit)) return explicit

  const profileType = tenant?.profile_type
  return getAllowedModules(profileType).filter(
    m => m !== MODULE_IDS.PRESTATEUR || profileType === 'service_provider'
  )
}

/**
 * Vérifie si un module est accessible pour un utilisateur donné.
 *  1. L'espace doit y avoir droit (profil + pack / activation Super Admin) —
 *     y compris pour le propriétaire : ce qui n'est pas dans l'abonnement
 *     n'apparaît pas dans l'interface.
 *  2. Les employés ont en plus besoin de la permission « view » sur le module.
 */
export function canAccessModule(user, moduleId) {
  if (!user) return false

  // Admins plateforme (hors espace commerçant)
  if (user.roles?.includes('super_admin')) return true

  const isCore = CORE_MODULES.includes(moduleId)

  // 1. Droits de l'espace
  if (!isCore) {
    const tenant = user.tenant
    if (!getAllowedModules(tenant?.profile_type).includes(moduleId)) return false
    if (!getTenantModules(tenant).includes(moduleId)) return false
  }

  // 2. Le propriétaire a tout ce que son espace possède
  if (user.roles?.includes('admin')) return true
  if (isCore) return true

  // 3. Permissions de l'employé (purchase-orders → purchase_orders)
  const permKey = moduleId.replace(/-/g, '_')
  return !!user.module_permissions?.[permKey]?.view
}

/**
 * Métadonnées lisibles pour l'UI admin (badges, labels).
 */
export const PROFILE_META = {
  manufacturer: {
    label:       'Fabricant',
    description: 'Vente + Production complète',
    color:       'bg-orange-50 text-orange-700 border-orange-200',
    dot:         'bg-orange-500',
    modules:     MODULE_PERMISSIONS.manufacturer.length,
  },
  reseller: {
    label:       'Revendeur',
    description: 'Outils de vente uniquement',
    color:       'bg-blue-50 text-blue-700 border-blue-200',
    dot:         'bg-blue-500',
    modules:     MODULE_PERMISSIONS.reseller.length,
  },
  wholesaler: {
    label:       'Grossiste',
    description: 'Vente en volume',
    color:       'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot:         'bg-emerald-500',
    modules:     MODULE_PERMISSIONS.wholesaler.length,
  },
  service_provider: {
    label:       'Prestataire',
    description: 'Services aux clients',
    color:       'bg-violet-50 text-violet-700 border-violet-200',
    dot:         'bg-violet-500',
    modules:     MODULE_PERMISSIONS.service_provider.length,
  },
}

/**
 * Fonctionnalités optionnelles (au-delà des modules) activées sur l'abonnement.
 * Source : tenant.features calculé par l'API (activation admin > pack).
 * Ex : hasFeature(user, 'credit')
 */
export function hasFeature(user, key) {
  const features = user?.tenant?.features ?? user?.tenant?.settings?.features
  return Array.isArray(features) && features.includes(key)
}

/**
 * Comptabilité : fonctionnalité optionnelle activée sur l'abonnement,
 * puis réservée au propriétaire ou aux employés qui ont la permission.
 */
export function canAccessAccounting(user) {
  if (!hasFeature(user, 'accounting')) return false
  if (user?.roles?.includes('admin')) return true
  return !!user?.module_permissions?.accounting?.view
}
