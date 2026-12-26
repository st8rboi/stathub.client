import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { PlayerLink } from '@/components/PlayerLink'
import { TeamLink } from '@/components/TeamLink'
import type { PlayerStatisticsRow, StatisticsRound } from '@/api/types'
import { Skeleton } from '@/components/Skeleton'
import { publicApi } from '@/api/publicApi'
import { useLeague, useLeagues, useTournamentStatistics } from '@/hooks'

/** На витрине — только верх каждого раздела, полный список скачивается файлом. */
const TOP_SIZE = 10

type SectionId = 'goals' | 'assists' | 'points' | 'yellow' | 'red' | 'keepers'

const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'goals', label: 'Бомбардиры' },
  { id: 'assists', label: 'Ассистенты' },
  { id: 'points', label: 'Гол+пас' },
  { id: 'keepers', label: 'Вратари' },
  { id: 'yellow', label: 'ЖК' },
  { id: 'red', label: 'КК' },
]

/** Колонка-метрика конкретного раздела: подпись и как её достать из строки. */
type MetricColumn = { label: string; value: (row: PlayerStatisticsRow) => number }

function columnsFor(section: SectionId): MetricColumn[] {
  switch (section) {
    case 'keepers':
      return [{ label: 'Предотвращённые голы (pG)', value: (row) => row.preventedGoals ?? 0 }]
    case 'goals':
      return [
        { label: 'М', value: (row) => row.matches },
        { label: 'Г', value: (row) => row.goals },
      ]
    case 'assists':
      return [
        { label: 'М', value: (row) => row.matches },
        { label: 'А', value: (row) => row.assists },
      ]
    case 'points':
      return [
        { label: 'Г', value: (row) => row.goals },
        { label: 'А', value: (row) => row.assists },
        { label: 'Г+П', value: (row) => row.goals + row.assists },
      ]
    case 'yellow':
      return [
        { label: 'М', value: (row) => row.matches },
        { label: 'ЖК', value: (row) => row.yellowCards },
      ]
    case 'red':
      return [
        { label: 'М', value: (row) => row.matches },
        { label: 'КК', value: (row) => row.redCards },
      ]
  }
}

/** Основная метрика раздела — по ней фильтруем нули и сортируем таблицу. */
function mainMetric(section: SectionId, row: PlayerStatisticsRow): number {
  switch (section) {
    case 'keepers':
      return row.preventedGoals ?? 0
    case 'goals':
      return row.goals
    case 'assists':
      return row.assists
    case 'points':
      return row.goals + row.assists
    case 'yellow':
      return row.yellowCards
    case 'red':
      return row.redCards
  }
}

function qualifies(section: SectionId, row: PlayerStatisticsRow): boolean {
  return section === 'keepers' ? row.preventedGoals != null : mainMetric(section, row) > 0
}

/**
 * Статистика игроков. Всегда в разрезе одного дивизиона турнира: дивизионы — независимые
 * соревнования, общий список бомбардиров на турнир смешивал бы их. Если дивизион один,
 * переключателя нет. Разделы — отдельные «топы» с разной сортировкой.
 */
function roundLabel(round: StatisticsRound): string {
  const formatDay = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`
  const firstDay = formatDay(round.firstDay)
  const dates = round.firstDay === round.lastDay ? firstDay : `${firstDay}–${formatDay(round.lastDay)}`
  return round.number === null
    ? `${round.stageName} · ${dates}`
    : `${round.stageName} · ${round.number} тур (${dates})`
}

export default function StatisticsPage() {
  const [params, setParams] = useSearchParams()
  const leagues = useLeagues('', '')

  const [slug, setSlug] = useState('')
  const [section, setSection] = useState<SectionId>('goals')

  // Лигу можно прийти по ссылке из турнира (?league=...&tournament=...).
  const leagueFromUrl = params.get('league') ?? ''
  const activeSlug = slug || leagueFromUrl || leagues.data?.[0]?.slug || ''

  const leaguePage = useLeague(activeSlug)
  const tournaments = leaguePage.data?.tournaments ?? []

  // По умолчанию — самый новый турнир лиги (текущий сезон): API отдаёт их от новых к старым.
  const tournamentId = params.get('tournament') ?? tournaments[0]?.id ?? ''
  const divisionId = params.get('division') || undefined
  const roundKey = params.get('round') || undefined
  const timeZone = params.get('timeZone') || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  const filters = { divisionId, round: roundKey, timeZone }
  const statistics = useTournamentStatistics(tournamentId, filters)
  const divisions = statistics.data?.divisions ?? []
  const rounds = statistics.isPlaceholderData && divisionId && statistics.data?.divisionId !== divisionId
    ? []
    : statistics.data?.rounds ?? []

  const rows = statistics.isPlaceholderData ? [] : statistics.data?.rows ?? []

  const sectionRows = useMemo(() => {
    return rows
      .filter((row) => qualifies(section, row))
      .sort((left, right) => {
        const byMetric = mainMetric(section, right) - mainMetric(section, left)
        return byMetric !== 0 ? byMetric : left.playerName.localeCompare(right.playerName, 'ru')
      })
  }, [rows, section])

  const columns = columnsFor(section)
  const topRows = sectionRows.slice(0, TOP_SIZE)
  const xlsxUrl = tournamentId
    ? publicApi.tournamentStatisticsXlsxUrl(tournamentId, {
        ...filters,
        divisionId: statistics.data?.divisionId ?? divisionId,
      })
    : ''

  const onLeagueChange = (value: string) => {
    setSlug(value)
    setParams({ league: value })
  }

  // Смена турнира сбрасывает дивизион: у другого турнира они свои.
  const onTournamentChange = (value: string) => {
    setParams({ league: activeSlug, tournament: value })
  }

  const onDivisionChange = (value: string) => {
    setParams({ league: activeSlug, tournament: tournamentId, division: value })
  }

  const onRoundChange = (value: string) => {
    const next = new URLSearchParams({ league: activeSlug, tournament: tournamentId })
    const selectedDivision = statistics.data?.divisionId ?? divisionId
    if (selectedDivision) next.set('division', selectedDivision)
    if (value) {
      next.set('round', value)
      next.set('timeZone', timeZone)
    }
    setParams(next)
  }

  return (
    <>
      <h1>Статистика игроков</h1>

      <div className="filters">
        <label>
          Лига
          <select value={activeSlug} onChange={(event) => onLeagueChange(event.target.value)}>
            {leagues.data?.length === 0 && <option value="">Нет лиг</option>}
            {(leagues.data ?? []).map((league) => (
              <option key={league.id} value={league.slug}>
                {league.name}
              </option>
            ))}
          </select>
        </label>

        <label>
          Турнир
          <select
            value={tournamentId}
            onChange={(event) => onTournamentChange(event.target.value)}
            disabled={tournaments.length === 0}
          >
            {tournaments.length === 0 && <option value="">Нет турниров</option>}
            {tournaments.map((tournament) => (
              <option key={tournament.id} value={tournament.id}>
                {tournament.name}
              </option>
            ))}
          </select>
        </label>

        {divisions.length > 1 && (
          <label>
            Дивизион
            <select
              value={statistics.data?.divisionId ?? ''}
              onChange={(event) => onDivisionChange(event.target.value)}
            >
              {divisions.map((division) => (
                <option key={division.id} value={division.id}>
                  {division.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {(rounds.length > 0 || roundKey) && (
          <label>
            Тур
            <select value={roundKey ?? ''} onChange={(event) => onRoundChange(event.target.value)}>
              <option value="">Все туры</option>
              {roundKey && !rounds.some((round) => round.key === roundKey) && (
                <option value={roundKey}>Выбранный тур</option>
              )}
              {rounds.map((round) => (
                <option key={round.key} value={round.key}>
                  {roundLabel(round)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {statistics.error && (
        <p className="notice">Не удалось загрузить статистику: {statistics.error.message}</p>
      )}

      {statistics.data && (
        <p className="crumb">
          <Link to={`/leagues/${statistics.data.tournament.leagueSlug}`}>
            ← {statistics.data.tournament.leagueName}
          </Link>{' '}
          · {statistics.data.tournament.name}
          {divisions.length > 1 &&
            ` · ${divisions.find((division) => division.id === statistics.data.divisionId)?.name ?? ''}`}
        </p>
      )}

      {tournamentId === '' ? (
        <p className="notice">Выберите турнир — статистика считается отдельно по каждому дивизиону турнира.</p>
      ) : (
        <>
          <nav className="date-strip" aria-label="Разделы статистики">
            {SECTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={item.id === section ? 'date-tab active' : 'date-tab'}
                onClick={() => setSection(item.id)}
              >
                {item.label}
                <span className="date-count">
                  {rows.filter((row) => qualifies(item.id, row)).length}
                </span>
              </button>
            ))}
          </nav>

          {(statistics.isPending || statistics.isPlaceholderData) && <Skeleton rows={6} />}

          {statistics.isSuccess && !statistics.isPlaceholderData && sectionRows.length === 0 && (
            <p className="notice">В этом разделе пока нет данных: всё появится после матчей.</p>
          )}

          {sectionRows.length > 0 && (
            <div className="competition competition--plain">
              <div className="table-scroll">
                <table className="standings-table">
                  <thead>
                    <tr>
                      <th className="col-index">#</th>
                      <th className="stats-name">Игрок</th>
                      <th className="col-extra">Команда</th>
                      {columns.map((column) => (
                        <th key={column.label} className="num">
                          {column.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {topRows.map((row, index) => (
                      <tr key={row.playerId}>
                        <td className="muted col-index">{index + 1}</td>
                        <td className="stats-name">
                          <div className="stats-player-cell">
                            {row.photoUrl ? (
                              <img src={row.photoUrl} alt="" className="stats-photo" loading="lazy" />
                            ) : (
                              <span className="stats-photo stats-photo--empty" aria-hidden="true">
                                {row.playerName.charAt(0)}
                              </span>
                            )}
                            <span className="stats-text">
                              <PlayerLink playerId={row.playerId} className="stats-player">
                                {row.playerName}
                              </PlayerLink>
                              <TeamLink
                                teamId={row.teamId}
                                tournamentId={tournamentId}
                                name={row.teamName}
                                hideLogo
                                className="stats-team-inline"
                              />
                            </span>
                          </div>
                        </td>
                        <td className="col-extra">
                          <TeamLink
                            teamId={row.teamId}
                            tournamentId={tournamentId}
                            name={row.teamName}
                            logoUrl={row.teamLogoUrl}
                          />
                        </td>
                        {columns.map((column, columnIndex) => (
                          <td key={column.label} className="num">
                            {columnIndex === columns.length - 1 ? (
                              <strong>{column.value(row)}</strong>
                            ) : (
                              column.value(row)
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {statistics.isSuccess && statistics.data.canExportStatistics && rows.length > 0 && (
            <div className="stats-full">
              <span className="muted">
                {sectionRows.length > TOP_SIZE && `Топ-${TOP_SIZE} из ${sectionRows.length}. `}
                Все показатели всех игроков ({rows.length}) — в таблице Excel.
              </span>
              <a className="stats-full-button" href={xlsxUrl} download>
                Полная статистика (.xlsx)
              </a>
            </div>
          )}
        </>
      )}

      <p className="footnote">
        М — матчи, в которых у игрока было событие; Г — голы, А — ассисты, Г+П — голы плюс
        передачи, ЖК/КК — карточки. Отменённые события и голы без указанного автора не учитываются.
      </p>
    </>
  )
}
