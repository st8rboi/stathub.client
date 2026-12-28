import { request, uploadFile } from '@/shared/api/client'

export type BackgroundKind = 'schedule' | 'header'

export interface MediaBackgroundsDto {
  scheduleUrl: string | null
  headerUrl: string | null
}

const backgroundPath = (tournamentId: string) => '/tournaments/' + tournamentId + '/media/backgrounds'

export function getBackgrounds(tournamentId: string) {
  return request<MediaBackgroundsDto>('GET', backgroundPath(tournamentId))
}

export async function changeBackground(tournamentId: string, kind: BackgroundKind, file: File | null) {
  const path = backgroundPath(tournamentId) + '/' + kind
  if (file) return (await uploadFile<{ url: string }>(path, file)).url
  await request<void>('DELETE', path)
  return null
}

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

  return request<{ tournamentName: string; divisions: DivisionSchedule[] }>('GET', `/tournaments/${tournamentId}/media/schedule?${params}`)
}

export interface BroadcastMatch {
  matchId: string
  number: number
  divisionId: string
  startsAt: string
  home: ScheduleTeam
  away: ScheduleTeam
  hasKey: boolean
}

export function getBroadcasts(tournamentId: string, from: string, before: string) {
  const params = new URLSearchParams({ from, before })
  return request<BroadcastMatch[]>('GET', `/tournaments/${tournamentId}/media/broadcasts?${params}`)
}

function keyPath(tournamentId: string, matchId: string) {
  return `/tournaments/${tournamentId}/media/broadcasts/${matchId}/key`
}

export function getBroadcastKey(tournamentId: string, matchId: string) {
  return request<{ key: string }>('GET', keyPath(tournamentId, matchId))
}

export function saveBroadcastKey(tournamentId: string, matchId: string, key: string) {
  return request<void>('PUT', keyPath(tournamentId, matchId), { key })
}

export function deleteBroadcastKey(tournamentId: string, matchId: string) {
  return request<void>('DELETE', keyPath(tournamentId, matchId))
}
