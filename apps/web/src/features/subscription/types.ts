export type Plan = 'Start' | 'Pro' | 'Premium'

export interface PlanLimits {
  plan: Plan
  activeLeagueLimit: number | null
  canManageFinance: boolean
}

export interface Subscription extends Omit<PlanLimits, 'plan'> {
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
