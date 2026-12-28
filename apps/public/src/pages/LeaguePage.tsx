import { useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import type { PublicLeaguePage, PublicMatch, PublicStagePage, PublicTournament } from '@/api/types'
import { FixtureRow } from '@/components/FixtureRow'
import { LiveMark } from '@/components/LiveMark'
import { PlayerLink } from '@/components/PlayerLink'
import { Skeleton } from '@/components/Skeleton'
import { StandingsTable } from '@/components/StandingsTable'
import { TeamLink } from '@/components/TeamLink'
import { isLive, publicKeys, useLeague, useStage, useTournamentStatistics } from '@/hooks'
import { formatDayMonth, formatTime, matchStatusLabels, stageFormatLabels, tournamentStatusLabels } from '@/labels'
import { useRealtime } from '@/realtime'
import './LeaguePage.css'

const tabs = {
  overview: 'Обзор',
  tournaments: 'Турниры',
  matches: 'Матчи',
  standings: 'Таблица',
  scorers: 'Бомбардиры',
}

type Tab = keyof typeof tabs

const plural = new Intl.PluralRules('ru')

function countLabel(value: number, one: string, few: string, many: string) {
  const form = plural.select(value)
  return form === 'one' ? one : form === 'few' ? few : many
}

function initials(name: string) {
  const words = name.trim().split(/\s+/)
  return (words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)).toUpperCase()
}

function tabLink(tab: Tab, params: URLSearchParams) {
  const next = new URLSearchParams(params)
  next.set('tab', tab)
  return '?' + next
}

export default function LeaguePage() {
  const { slug = '' } = useParams()
  const league = useLeague(slug)

  if (league.error) return <p className="notice">Не удалось загрузить лигу: {league.error.message}</p>
  if (!league.data) return <Skeleton rows={5} />

  return <LeagueProfile {...league.data} />
}

function LeagueProfile({ league, tournaments, headerUrl }: PublicLeaguePage) {
  const [params, setParams] = useSearchParams()
  const tab = (Object.keys(tabs) as Tab[]).find((key) => key === params.get('tab')) ?? 'overview'
  // API возвращает новые турниры первыми. Предпочитаем действующий с опубликованными этапами.
  const tournament = tournaments.find((item) => item.id === params.get('tournament'))
    ?? tournaments.find((item) => item.status === 'Active' && item.stages.length)
    ?? tournaments.find((item) => item.stages.length)
    ?? tournaments[0]
  const divisions = tournament?.divisions ?? []
  const division = divisions.find((item) => item.id === params.get('division'))
    ?? divisions.find((item) => item.stages.length)
    ?? divisions[0]
  const stages = division?.stages ?? []
  const stage = stages.find((item) => item.id === params.get('stage')) ?? stages[0]
  const statistics = new URLSearchParams({ league: league.slug, tournament: tournament?.id ?? '' })
  if (division) statistics.set('division', division.id)

  return (
    <>
      <p className="crumb"><Link to="/leagues">← Все лиги</Link></p>
      <LeagueHeader headerUrl={headerUrl} league={league} tournaments={tournaments} tab={tab} />

      {!tournament ? (
        <p className="notice">В лиге пока нет турниров.</p>
      ) : tab === 'tournaments' ? (
        tournaments.map((item) => <TournamentCard key={item.id} tournament={item} slug={league.slug} />)
      ) : (
        <>
          <div className="league-selection">
            {tournaments.length > 1 ? (
              <select aria-label="Турнир" value={tournament.id}
                onChange={(event) => setParams({ tab, tournament: event.target.value })}>
                {tournaments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            ) : <strong>{tournament.name}</strong>}
            {divisions.length > 1 && (
              <select aria-label="Дивизион" value={division.id}
                onChange={(event) => setParams({ tab, tournament: tournament.id, division: event.target.value })}>
                {divisions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            )}
            {tab !== 'scorers' && stage && (
              <>
                {stages.length > 1 ? (
                  <select aria-label="Этап" value={stage.id}
                    onChange={(event) => setParams({ tab, tournament: tournament.id, division: division.id, stage: event.target.value })}>
                    {stages.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                ) : <span className="muted">{stage.name}</span>}
                <Link className="section-link" to={`/stages/${stage.id}`}>К этапу →</Link>
              </>
            )}
          </div>

          {!stage ? (
            <p className="notice">Этапы ещё не заданы.</p>
          ) : (
            <div className={tab === 'overview' ? 'league-overview' : undefined}>
              {tab !== 'scorers' && <StageContent stageId={stage.id} tab={tab} />}
              {(tab === 'overview' || tab === 'scorers') && (
                <Scorers tournamentId={tournament.id} divisionId={division.id}
                  compact={tab === 'overview'} statisticsUrl={`/statistics?${statistics}`} />
              )}
            </div>
          )}
        </>
      )}
    </>
  )
}

function LeagueHeader({ league, tournaments, headerUrl, tab }: PublicLeaguePage & { tab: Tab }) {
  const [params] = useSearchParams()
  const location = [league.city, league.region].filter(Boolean).join(', ')
  const stageCount = tournaments.reduce((sum, item) => sum + item.stages.length, 0)

  return (
    <header className="league-cover">
      <div className="league-banner">
        {headerUrl && <img className="league-background" key={headerUrl} src={headerUrl} alt="" onError={(event) => { event.currentTarget.hidden = true }} />}
        <svg className="league-pitch" viewBox="0 0 540 360" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M4 4H536V356H4Z M270 4V356 M536 75H450V285H536 M536 135H505V225H536 M450 142a49 49 0 0 0 0 76" />
          <circle cx="270" cy="180" r="49" />
          <circle cx="270" cy="180" r="3" fill="currentColor" />
          <circle cx="481" cy="180" r="3" fill="currentColor" />
        </svg>
        <div className="league-identity">
          <span className="league-emblem">
            {league.logoUrl ? <img src={league.logoUrl} alt="" /> : initials(league.name)}
          </span>
          <div>
            <h1>{league.name}</h1>
            <div className="league-place">
              {location && (
                <span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" />
                    <circle cx="12" cy="10" r="2.5" />
                  </svg>
                  {location}
                </span>
              )}
              {league.sport === 'Football' ? 'Футбол' : league.sport}
            </div>
          </div>
        </div>
        <div className="league-totals">
          <span>
            <strong>{tournaments.length}</strong>
            {countLabel(tournaments.length, 'турнир', 'турнира', 'турниров')}
          </span>
          <span>
            <strong>{stageCount}</strong>
            {countLabel(stageCount, 'этап', 'этапа', 'этапов')}
          </span>
        </div>
      </div>
      {tournaments.length > 0 && (
        <nav className="league-tabs" aria-label="Разделы лиги">
          {Object.entries(tabs).map(([key, title]) => (
            <Link key={key} to={tabLink(key as Tab, params)} aria-current={tab === key ? 'page' : undefined}>
              {title}
            </Link>
          ))}
        </nav>
      )}
    </header>
  )
}

function TournamentCard({ tournament, slug }: { tournament: PublicTournament; slug: string }) {
  const date = (value: string) => value.split('-').reverse().join('.')
  return (
    <section className="competition league-tournament">
      <div className="competition-head competition-head--static">
        <Link className="competition-title" to={`?tab=overview&tournament=${tournament.id}`}>
          <span className="competition-name">{tournament.name}</span>
          <span className="competition-meta">
            {tournamentStatusLabels[tournament.status] ?? tournament.status} · {date(tournament.startDate)}
            {tournament.endDate && ` — ${date(tournament.endDate)}`}
          </span>
        </Link>
        <Link to={`/statistics?league=${encodeURIComponent(slug)}&tournament=${tournament.id}`} className="section-link">
          Статистика →
        </Link>
      </div>
      <div className="competition-body">
        {!tournament.stages.length && <p className="league-empty">Этапы ещё не заданы.</p>}
        {tournament.divisions.map((division) => division.stages.map((stage) => (
          <Link key={stage.id} to={`/stages/${stage.id}`} className="stage-row">
            <span>
              {tournament.divisions.length === 1 ? stage.name
                : division.stages.length === 1 ? division.name : `${division.name} · ${stage.name}`}
            </span>
            <span className="badge">{stageFormatLabels[stage.formatType] ?? stage.formatType}</span>
          </Link>
        )))}
      </div>
    </section>
  )
}

function StageContent({ stageId, tab }: { stageId: string; tab: Tab }) {
  const stage = useStage(stageId)
  const queryClient = useQueryClient()
  useRealtime({ stageId }, () => {
    void queryClient.invalidateQueries({ queryKey: publicKeys.stage(stageId) })
  })

  if (stage.error) return <p className="notice">Не удалось загрузить этап: {stage.error.message}</p>
  if (!stage.data) return <Skeleton rows={5} />

  const playoff = stage.data.stage.formatType === 'Playoff'
  const compact = tab === 'overview'
  return (
    <>
      {tab !== 'standings' && <Matches matches={stage.data.matches} compact={compact} />}
      {tab !== 'matches' && !playoff && <LeagueStandings data={stage.data} compact={compact} />}
      {tab === 'standings' && playoff && (
        <p className="notice">В плей-офф нет турнирной таблицы. <Link to={`/stages/${stageId}`}>Матчи этапа →</Link></p>
      )}
    </>
  )
}

function LeagueStandings({ data, compact }: { data: PublicStagePage; compact: boolean }) {
  const [params] = useSearchParams()
  const { stage, standings, standingsGroups } = data
  const groups = compact
    ? standingsGroups.map((group) => ({ ...group, rows: group.rows.slice(0, 3) }))
    : standingsGroups

  return (
    <section>
      <div className="section-head">
        <h2>Таблица <LiveMark rows={standings} /></h2>
        {compact && <Link className="section-link" to={tabLink('standings', params)}>Вся таблица →</Link>}
      </div>
      <div className="competition">
        <StandingsTable stageId={stage.id} rows={compact ? standings.slice(0, 5) : standings}
          groups={groups} compact={compact} />
      </div>
    </section>
  )
}

function Matches({ matches, compact }: { matches: PublicMatch[]; compact: boolean }) {
  const [params] = useSearchParams()
  const ordered = [...matches].sort((a, b) => Date.parse(a.scheduledTimeUtc) - Date.parse(b.scheduledTimeUtc))
  const live = ordered.filter(isLive)
  const scheduled = ordered.filter((match) => match.status === 'Scheduled')
  const finished = ordered.filter((match) => match.status === 'Finished').reverse()
  const featured = compact ? live[0] ?? scheduled[0] ?? finished[0] : undefined
  const sections = [
    { title: 'Сейчас играют', rows: live },
    { title: 'Расписание', rows: scheduled },
    { title: 'Результаты', rows: finished },
    { title: 'Отменённые матчи', rows: compact && featured ? [] : ordered.filter((match) => match.status === 'Cancelled') },
  ]

  return (
    <section className="league-matches">
      <div className="section-head">
        <h2>Матчи</h2>
        {compact && <Link className="section-link" to={tabLink('matches', params)}>Все матчи →</Link>}
      </div>
      {matches.length === 0 && <p className="competition league-empty">На этом этапе пока нет матчей.</p>}
      {featured && <FeaturedMatch match={featured} />}
      {sections.map(({ title, rows }) => {
        const rest = rows.filter((match) => match !== featured)
        if (!rest.length) return null
        return (
          <div className="competition" key={title}>
            <h3 className="stage-round-head">{title}</h3>
            <div className="competition-body">
              {(compact ? rest.slice(0, 3) : rest).map((match) => <FixtureRow key={match.id} match={match} showDate />)}
            </div>
          </div>
        )
      })}
    </section>
  )
}

function FeaturedMatch({ match }: { match: PublicMatch }) {
  const location = useLocation()
  const scheduled = match.status === 'Scheduled'
  const title = scheduled ? 'Ближайший матч' : match.status === 'Finished' ? 'Последний матч' : matchStatusLabels[match.status]
  const team = (name: string, logo: string | null) => (
    <span className="league-side">
      {logo ? <img src={logo} alt="" /> : <span aria-hidden="true">{initials(name)}</span>}
      {name}
    </span>
  )

  return (
    <Link className="competition league-feature" to={`/matches/${match.id}`} state={{ from: location.pathname + location.search }}>
      {team(match.homeTeamName, match.homeTeamLogoUrl)}
      <span className="matchboard-center">
        <span className={isLive(match) ? 'badge live' : 'matchboard-status'}>{title}</span>
        <strong>{scheduled ? formatTime(match.scheduledTimeUtc) : `${match.homeScore} : ${match.awayScore}`}</strong>
        <span className="matchboard-clock">{formatDayMonth(match.scheduledTimeUtc)}</span>
      </span>
      {team(match.awayTeamName, match.awayTeamLogoUrl)}
    </Link>
  )
}

type ScorersProps = { tournamentId: string; divisionId: string; compact: boolean; statisticsUrl: string }

function Scorers({ tournamentId, divisionId, compact, statisticsUrl }: ScorersProps) {
  const [params] = useSearchParams()
  const statistics = useTournamentStatistics(tournamentId, { divisionId })
  const players = (statistics.data?.rows ?? [])
    .filter((row) => row.goals > 0)
    .sort((a, b) => b.goals - a.goals || a.playerName.localeCompare(b.playerName, 'ru'))

  return (
    <section>
      <div className="section-head">
        <h2>Бомбардиры</h2>
        <Link className="section-link" to={compact ? tabLink('scorers', params) : statisticsUrl}>
          {compact ? 'Весь список →' : 'Статистика →'}
        </Link>
      </div>
      {statistics.error ? (
        <p className="notice">Не удалось загрузить статистику: {statistics.error.message}</p>
      ) : statistics.isPending || statistics.isPlaceholderData ? (
        <Skeleton rows={3} />
      ) : (
        <div className="competition">
          <div className="league-ranking">
            <span>{statistics.data.divisions.length > 1 ? 'Все этапы дивизиона' : 'Все этапы турнира'}</span>
            <span>Голы</span>
          </div>
          {players.length === 0 && <p className="league-empty">В списке пока нет бомбардиров.</p>}
          {(compact ? players.slice(0, 3) : players).map((row, index) => (
            <div key={row.playerId} className="league-player">
              <span className="muted">{index + 1}</span>
              {row.photoUrl ? (
                <img src={row.photoUrl} alt="" className="stats-photo" loading="lazy" />
              ) : (
                <span className="stats-photo stats-photo--empty" aria-hidden="true">{row.playerName.charAt(0)}</span>
              )}
              <div className="stats-text">
                <PlayerLink playerId={row.playerId} className="stats-player">{row.playerName}</PlayerLink>
                {row.teamName && <TeamLink teamId={row.teamId} name={row.teamName} tournamentId={tournamentId} hideLogo />}
              </div>
              <strong>{row.goals}</strong>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
