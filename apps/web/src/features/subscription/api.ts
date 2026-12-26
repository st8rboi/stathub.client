import { request } from '@/shared/api/client'
import type { Assignment, CurrentSubscription, HistoryEntry, Organization, PlanLimits, Subscription } from './types'

const subscriptionPath = (id: string) => `/platform/organizations/${id}/subscription`

export const subscriptionApi = {
  plans: () => request<PlanLimits[]>('GET', '/subscriptions/plans'),
  current: () => request<CurrentSubscription>('GET', '/subscriptions/current'),
  organizations: () => request<Organization[]>('GET', '/platform/organizations'),
  history: (id: string) => request<HistoryEntry[]>('GET', `${subscriptionPath(id)}/history`),
  assign: (id: string, assignment: Assignment) => request<Subscription>('PUT', subscriptionPath(id), assignment),
}
