import { request } from '@/shared/api/client'

export interface ScheduleTeam {
  name: string
  logoUrl: string | null
}

interface DivisionSchedule {
  divisionId: string
  name: string
  matches: {
    matchId: string
    startsAt: string
    home: ScheduleTeam
    away: ScheduleTeam
  }[]
}

export interface SchedulePostQuery {
  from: string
  through: string
  timeZone: string
  roundNumber?: string
}

export function getSchedulePost(tournamentId: string, query: SchedulePostQuery) {
  const params = new URLSearchParams({
    from: query.from,
    through: query.through,
    timeZone: query.timeZone,
  })
  if (query.roundNumber) params.set('roundNumber', query.roundNumber)

  return request<{ divisions: DivisionSchedule[] }>('GET', `/tournaments/${tournamentId}/media/schedule?${params}`)
}
