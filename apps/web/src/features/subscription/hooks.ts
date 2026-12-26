import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAccounts, useAssignments } from '@/features/accounts/hooks'
import { useAuth } from '@/features/auth/authContext'
import type { UserProfile } from '@/features/auth/types'
import { subscriptionApi } from './api'
import type { Assignment, Organization } from './types'

export const canViewSubscription = (user: UserProfile | null) =>
  Boolean(user?.tenantId && (user.role === 'Organizer' || user.role === 'Admin'))

export const currentKey = ['subscription', 'current'] as const
const organizationsKey = ['platform', 'organizations'] as const
const historyKey = (id: string) => ['platform', 'history', id] as const

export function useCurrentSubscription() {
  const { user } = useAuth()
  const query = useQuery({
    queryKey: [...currentKey, user?.tenantId],
    queryFn: subscriptionApi.current,
    enabled: canViewSubscription(user),
    // Подписку может изменить суперадмин, пока вкладка открыта.
    refetchInterval: 60_000,
  })
  const limit = query.data?.subscription.activeLeagueLimit
  return {
    ...query,
    canCreateLeague: query.isSuccess && (limit === null || (limit !== undefined && query.data.activeLeagues < limit)),
    canUseMedia: query.isSuccess && query.data.subscription.canUseMedia,
    canManageFinance: query.isSuccess && query.data.subscription.canManageFinance,
  }
}

export function useStaffCount() {
  const users = useAccounts()
  const assignments = useAssignments()
  if (users.isError || assignments.isError) return null
  if (!users.data || !assignments.data) return undefined

  const staff = new Set(assignments.data
    .filter(({ role }) => role === 'Admin' || role === 'Referee' || role === 'Statistician')
    .map(({ userId }) => userId))
  return users.data.filter((user) => user.isActive && user.role !== 'Organizer' && staff.has(user.id)).length
}

export const usePlans = () =>
  useQuery({ queryKey: ['subscription', 'plans'], queryFn: subscriptionApi.plans })

export const useOrganizations = () =>
  useQuery({ queryKey: organizationsKey, queryFn: subscriptionApi.organizations })

export const useHistory = (id: string) =>
  useQuery({ queryKey: historyKey(id), queryFn: () => subscriptionApi.history(id) })

export function useAssignSubscription(id: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (assignment: Assignment) => subscriptionApi.assign(id, assignment),
    onSuccess: async (subscription) => {
      await client.cancelQueries({ queryKey: organizationsKey })
      client.setQueryData<Organization[]>(organizationsKey, (items) =>
        items?.map((item) => item.id === id ? { ...item, subscription } : item),
      )
      void client.invalidateQueries({ queryKey: historyKey(id) })
      void client.invalidateQueries({ queryKey: organizationsKey })
    },
  })
}
