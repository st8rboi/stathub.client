export type StandingsRow = {
  teamId: string
  teamName: string
  teamLogoUrl: string | null
  played: number
  wins: number
  draws: number
  losses: number
  goalsFor: number
  goalsAgainst: number
  goalDifference: number
  points: number
  /** Место в своей таблице (в группе — внутри группы). */
  position: number
  /** Команда в зоне выхода в следующий этап. */
  qualifies: boolean
  /** Команда в зоне вылета. */
  eliminated: boolean
  /** Команда сейчас играет: строка уже учитывает текущий счёт этого матча; null — не играет. */
  live: StandingsLiveMatch | null
}

/** Идущий матч глазами команды строки: её голы первыми. */
export type StandingsLiveMatch = {
  matchId: string | null
  goalsFor: number
  goalsAgainst: number
  outcome: 'Win' | 'Draw' | 'Loss'
}

/** Таблица одной группы кругового этапа. */
export type StandingsGroup = {
  groupId: string
  name: string
  rows: StandingsRow[]
}

export type PublicLeague = {
  id: string
  name: string
  slug: string
  sport: string
  city: string | null
  region: string | null
  logoUrl: string | null
  dataSource: string
}

export type PublicStageSummary = {
  id: string
  order: number
  name: string
  formatType: string
  divisionId: string
}

/** Дивизион турнира — независимое соревнование со своими командами, таблицей и статистикой. */
export type PublicDivision = {
  id: string
  order: number
  name: string
  stages: PublicStageSummary[]
}

export type PublicTournament = {
  id: string
  name: string
  startDate: string
  endDate: string | null
  status: string
  /** Все этапы плоским списком. */
  stages: PublicStageSummary[]
  /** Дерево «дивизион → этапы». Один дивизион на витрине не показываем. */
  divisions: PublicDivision[]
}

export type PublicLeaguePage = {
  headerUrl: string | null
  league: PublicLeague
  tournaments: PublicTournament[]
}

export type PublicStage = {
  id: string
  name: string
  order: number
  formatType: string
  tournamentName: string
  tournamentId: string
  leagueName: string
  leagueSlug: string
  leagueLogoUrl: string | null
  winPoints: number
  drawPoints: number
  lossPoints: number
  divisionId: string
  divisionName: string
  /** Сколько дивизионов в турнире: при одном уровень дивизиона скрыт. */
  divisionsCount: number
  /** Сколько первых команд выходит дальше (при группах — из каждой); null — никто. */
  qualifiersCount: number | null
  /** Сколько последних команд вылетает (при группах — из каждой); null — никто. */
  eliminatedCount: number | null
}

/** День с матчами в часовом поясе зрителя: `date` — «YYYY-MM-DD». */
export type PublicMatchDay = {
  date: string
  count: number
}

export type PublicMatch = {
  id: string
  /** Короткий сквозной номер — по нему оверлей трансляции находит матч. */
  number?: number
  stageId: string
  stageName: string
  tournamentName: string
  leagueName: string
  leagueSlug: string
  leagueLogoUrl: string | null
  homeTeamId: string
  homeTeamName: string
  homeTeamLogoUrl: string | null
  awayTeamId: string
  awayTeamName: string
  awayTeamLogoUrl: string | null
  status: string
  homeScore: number
  awayScore: number
  currentPeriod: number
  periodsCount: number
  scheduledTimeUtc: string
  startedAtUtc: string | null
  periodStartedAtUtc: string | null
  pausedAtUtc: string | null
  periodPausedMilliseconds: number
  /** Длительность периода по регламенту; нужна, чтобы считать минуту как на флешскоре (2-й тайм с 46'). */
  periodDurationMinutes?: number
  /** Дивизион матча; null, если дивизион в турнире один. */
  divisionName?: string | null
}

export type PublicEvent = {
  id: string
  type: string
  teamName: string | null
  playerName: string | null
  occurredAtUtc: string
  isVoided: boolean
  reason: string | null
  // Поля ниже сервер может ещё не отдавать — клиент работает и без них.
  teamId?: string | null
  /** Ассистент гола или выходящий на замену. */
  relatedPlayerName?: string | null
  /** Для EventVoided — какое событие отменено. */
  targetEventId?: string | null
  /** Период и игровые секунды от его начала без учёта пауз. */
  period?: number | null
  elapsedSeconds?: number | null
  /** Фото игрока — для плашек трансляционного оверлея. */
  playerPhotoUrl?: string | null
  /** Id автора события и второго игрока — для ссылок на профиль. */
  playerId?: string | null
  relatedPlayerId?: string | null
  /** Вид гола — только у Goal; null у старых событий (обычный гол). */
  goalKind?: GoalKind | null
  scoreValue?: number | null
}

export type GoalKind = 'Regular' | 'Penalty' | 'Bonus'

/** Командная статистика матча. shots — все удары, включая удары в створ; expectedGoals — сумма xG ударов. */
export type PublicTeamStats = {
  shots: number
  shotsOnTarget: number
  fouls: number
  corners: number
  expectedGoals: number
}

export type PublicMatchStatistics = {
  home: PublicTeamStats
  away: PublicTeamStats
}

export type PublicMatchPage = {
  match: PublicMatch
  events: PublicEvent[]
  bonusBall?: { teamId: string; expiresAtUtc: string } | null
  /** null — статистику по матчу не вели; вкладку «Статистика» тогда не показываем. */
  statistics?: PublicMatchStatistics | null
}

export type PublicStagePage = {
  stage: PublicStage
  matches: PublicMatch[]
  standings: StandingsRow[]
  /** Заполнен у группового этапа; тогда standings — те же строки подряд. */
  standingsGroups: StandingsGroup[]
  /** Этапы того же дивизиона — переключатель «круг / плей-офф». */
  divisionStages: PublicStageSummary[]
}

export type PlayerStatisticsRow = {
  preventedGoals: number | null
  playerId: string
  playerName: string
  photoUrl: string | null
  teamId: string | null
  teamName: string | null
  teamLogoUrl: string | null
  matches: number
  goals: number
  assists: number
  ownGoals: number
  yellowCards: number
  redCards: number
}

export type PublicTournamentHeader = {
  id: string
  name: string
  leagueName: string
  leagueSlug: string
  leagueLogoUrl: string | null
}

export type StatisticsRound = {
  key: string
  stageName: string
  number: number | null
  firstDay: string
  lastDay: string
}

/** Статистика игроков одного дивизиона турнира с фильтром по туру. */
export type TournamentStatistics = {
  canExportStatistics: boolean
  tournament: PublicTournamentHeader
  rows: PlayerStatisticsRow[]
  divisionId: string | null
  divisions: { id: string; name: string; order: number }[]
  rounds: StatisticsRound[]
  selectedRound: StatisticsRound | null
}

export type PublicTeam = {
  id: string
  name: string
  city: string | null
  logoUrl: string | null
}

/** Участие команды в этапе опубликованной лиги. status — заявка (Active/Withdrawn) или null. */
export type PublicTeamParticipation = {
  stageId: string
  stageName: string
  tournamentId: string
  tournamentName: string
  leagueName: string
  leagueSlug: string
  leagueLogoUrl: string | null
  status: string | null
  divisionId: string
  /** null, если дивизион в турнире один. */
  divisionName: string | null
}

/** Игрок заявки со статистикой за матчи команды во всех этапах дивизиона. */
export type PublicTeamPlayer = {
  playerId: string
  fullName: string
  photoUrl: string | null
  birthDate: string | null
  /** Active | TransferredOut | Released */
  status: string
  joinedOn: string
  leftOn: string | null
  matches: number
  goals: number
  assists: number
  ownGoals: number
  yellowCards: number
  redCards: number
}

export type PublicTeamPage = {
  team: PublicTeam
  participations: PublicTeamParticipation[]
  stage: PublicStage
  matches: PublicMatch[]
  standings: StandingsRow[]
  players: PublicTeamPlayer[]
  standingsGroups: StandingsGroup[]
}

/** Шапка профиля игрока. */
export type PublicPlayer = {
  id: string
  fullName: string
  photoUrl: string | null
  birthDate: string | null
}

/**
 * Выступление игрока: заявка за команду в дивизион турнира со статистикой за эту команду.
 * stageId — этап, на котором открывать страницу команды.
 */
export type PublicPlayerCareerRow = {
  tournamentId: string
  tournamentName: string
  leagueName: string
  leagueSlug: string
  leagueLogoUrl: string | null
  divisionId: string
  /** null, если дивизион в турнире один. */
  divisionName: string | null
  stageId: string
  teamId: string
  teamName: string
  teamLogoUrl: string | null
  /** Active, TransferredOut или Released. */
  status: string
  joinedOn: string
  leftOn: string | null
  matches: number
  goals: number
  assists: number
  ownGoals: number
  yellowCards: number
  redCards: number
  penaltyGoals: number
  penaltiesMissed: number
}

/** Профиль игрока: выступления в опубликованных лигах, свежие первыми. */
export type PublicPlayerPage = {
  player: PublicPlayer
  career: PublicPlayerCareerRow[]
}
