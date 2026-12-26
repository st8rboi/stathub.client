export type Plan = 'Start' | 'Pro' | 'Premium'

interface Capabilities {
  activeLeagueLimit: number | null
  staffLimit: number | null
  canManageFinance: boolean
  canAppointAdmins: boolean
  canExportStatistics: boolean
  canUseMedia: boolean
}

export interface PlanLimits extends Capabilities {
  plan: Plan
  prices: { months: number; rubles: number }[]
}

export interface Subscription extends Capabilities {
  tenantId: string
  assignedPlan: Plan
  effectivePlan: Plan
  expiresAtUtc: string | null
  graceEndsAtUtc: string | null
  inGracePeriod: boolean
}

export interface CurrentSubscription {
  subscription: Subscription
  activeLeagues: number
}

export interface Organization {
  id: string
  name: string
  slug: string
  status: 'Active' | 'Suspended'
  subscription: Subscription
}

export type Assignment = { plan: 'Start' } | { plan: 'Pro' | 'Premium'; expiresAtUtc: string }

export interface HistoryEntry {
  id: number
  plan: Plan
  changedAtUtc: string
  changedByUserId: string
  expiresAtUtc: string | null
}
