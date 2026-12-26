import { request } from './client'
import type {
  PublicLeague,
  PublicLeaguePage,
  PublicMatch,
  PublicMatchDay,
  PublicMatchPage,
  PublicPlayerPage,
  PublicStagePage,
  PublicTeamPage,
  TournamentStatistics,
} from './types'

export type StatisticsFilters = {
  divisionId?: string
  round?: string
  timeZone?: string
}

function query(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams()

  for (const [key, value] of Object.entries(params)) {
    if (value && value.trim()) search.set(key, value.trim())
  }

  const serialized = search.toString()
  return serialized ? `?${serialized}` : ''
}

export const publicApi = {
  leagues: (club?: string, city?: string) =>
    request<PublicLeague[]>(`/public/leagues${query({ query: club, city })}`),
  league: (slug: string) => request<PublicLeaguePage>(`/public/leagues/${encodeURIComponent(slug)}`),
  stage: (stageId: string) => request<PublicStagePage>(`/public/stages/${stageId}`),
  /** Расписание на интервал: полоса дат и список соревнований строятся из одного ответа. */
  schedule: (fromUtc: Date, toUtc: Date) =>
    request<PublicMatch[]>(
      `/public/matches${query({ fromUtc: fromUtc.toISOString(), toUtc: toUtc.toISOString() })}`,
    ),
  /** Дни с матчами опубликованных лиг; граница дня — по часовому поясу зрителя (IANA). */
  matchDays: (timeZone: string) =>
    request<PublicMatchDay[]>(`/public/match-days${query({ timeZone })}`),
  match: (matchId: string) => request<PublicMatchPage>(`/public/matches/${matchId}`),
  overlay: (id: string) => request<PublicMatchPage>(`/public/matches/${encodeURIComponent(id)}/overlay`),
  /** Матч по короткому сквозному номеру — для ссылки на оверлей трансляции. */
  matchByNumber: (number: number) => request<PublicMatchPage>(`/public/matches/by-number/${number}`),
  /** Без этапа сервер выбирает самое свежее участие в указанном турнире или среди всех турниров. */
  team: (teamId: string, stageId?: string, tournamentId?: string) =>
    request<PublicTeamPage>(`/public/teams/${teamId}${query({ stageId, tournamentId })}`),
  /** Профиль игрока: выступления в опубликованных лигах. */
  player: (playerId: string) => request<PublicPlayerPage>(`/public/players/${playerId}`),
  live: () => request<PublicMatch[]>('/public/live'),
  tournamentStatistics: (tournamentId: string, filters: StatisticsFilters) =>
    request<TournamentStatistics>(`/public/tournaments/${tournamentId}/statistics${query(filters)}`),
  tournamentStatisticsXlsxUrl: (tournamentId: string, filters: StatisticsFilters) =>
    `/api/public/tournaments/${tournamentId}/statistics.xlsx${query(filters)}`,
}
