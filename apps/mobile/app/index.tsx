import { Redirect, useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import type { RefereeMatch } from '../src/api/types'
import { useAuth } from '../src/auth/AuthProvider'
import { formatDateTime } from '../src/match/format'
import { statusLabels } from '../src/match/status'
import { useSyncOverview } from '../src/events/syncEngine'
import { useMyMatches } from '../src/hooks/useMyMatches'
import { useTeamNames } from '../src/hooks/useTeamNames'
import { loadRecentMatches, type RecentMatch } from '../src/storage/recentMatches'
import { MatchRow } from '../src/match/MatchRow'
import { colors, fontSize, radius, spacing } from '../src/theme'
import { Button } from '../src/ui/Button'
import { Card, MutedText, SectionTitle } from '../src/ui/Card'
import { Field } from '../src/ui/Field'
import { Screen } from '../src/ui/Screen'

function assignmentPriority(match: RefereeMatch, today: number): number {
  switch (match.status) {
    case 'InProgress':
    case 'Pause':
    case 'Halftime':
      return 0
    case 'Scheduled':
      return Date.parse(match.scheduledTimeUtc) >= today ? 1 : 2
    default:
      return 3
  }
}

export default function HomeScreen() {
  const router = useRouter()
  const { status, user, logout } = useAuth()
  const [recent, setRecent] = useState<RecentMatch[]>([])
  const [matchSearch, setMatchSearch] = useState('')
  const [showArchive, setShowArchive] = useState(false)

  const myMatches = useMyMatches()
  const sync = useSyncOverview()

  // Названия команд подтягиваются пачкой на все недавние матчи, а не по строке.
  const teamName = useTeamNames(
    recent.flatMap((item) => [item.match.homeTeamId, item.match.awayTeamId]),
  )

  // Кэш недавних матчей перечитывается при каждом возврате на экран:
  // после матча статус в списке уже обновлён.
  useFocusEffect(
    useCallback(() => {
      let active = true

      void loadRecentMatches().then((items) => {
        if (active) setRecent(items)
      })

      void myMatches.refetch()

      return () => {
        active = false
      }
    }, [myMatches.refetch]),
  )

  if (status === 'anonymous') return <Redirect href="/login" />

  const assignments = myMatches.data ?? []
  const today = new Date().setHours(0, 0, 0, 0)
  const search = matchSearch.trim().toLocaleLowerCase('ru-RU').replaceAll('ё', 'е')
  const visibleAssignments = assignments
    .filter((match) => {
      const archived = assignmentPriority(match, today) === 3
      const names = [match.homeTeamName, match.awayTeamName, match.tournamentName, match.leagueName]
        .join(' ')
        .toLocaleLowerCase('ru-RU')
        .replaceAll('ё', 'е')
      return archived === showArchive && names.includes(search)
    })
    .sort((left, right) => {
      const leftPriority = assignmentPriority(left, today)
      const rightPriority = assignmentPriority(right, today)
      const dateOrder = Date.parse(left.scheduledTimeUtc) - Date.parse(right.scheduledTimeUtc)
      return leftPriority - rightPriority || (leftPriority === 1 ? dateOrder : -dateOrder)
    })

  return (
    <Screen>
      <Card>
        <View style={styles.rowBetween}>
          <Text style={styles.heading}>{user?.displayName ?? 'Судья'}</Text>
          <Button title="Выйти" variant="ghost" onPress={() => void logout()} />
        </View>
        <MutedText>{user?.tenantName ?? ''}</MutedText>
      </Card>

      {sync.pending > 0 ? (
        <Card>
          <SectionTitle>Не отправлено событий: {sync.pending}</SectionTitle>
          <MutedText>
            {sync.problem?.message ?? 'Отправляем на сервер.'} События хранятся на устройстве и уйдут,
            пока приложение открыто и есть связь.
          </MutedText>
        </Card>
      ) : null}

      <Card>
        <SectionTitle>Мои матчи</SectionTitle>

        {myMatches.isPending && !myMatches.data ? <MutedText>Загружаем назначения…</MutedText> : null}

        {myMatches.error ? (
          <MutedText>
            {myMatches.data ? 'Нет связи, показан последний сохранённый список.' : 'Не удалось получить назначения.'}{' '}
            {myMatches.error instanceof Error ? myMatches.error.message : ''}
          </MutedText>
        ) : null}

        {myMatches.offlineReady ? (
          <MutedText>Готово к работе без сети матчей: {myMatches.offlineReady}.</MutedText>
        ) : null}

        {myMatches.data?.length === 0 ? (
          <MutedText>
            Назначений пока нет. Организатор назначит вас на матч — он появится здесь автоматически.
          </MutedText>
        ) : null}

        {assignments.length > 0 ? (
          <>
            <View style={styles.matchFilters}>
              <Button
                title="К проведению"
                variant={showArchive ? 'secondary' : 'primary'}
                compact
                style={styles.matchFilter}
                onPress={() => setShowArchive(false)}
              />
              <Button
                title="Архив"
                variant={showArchive ? 'primary' : 'secondary'}
                compact
                style={styles.matchFilter}
                onPress={() => setShowArchive(true)}
              />
            </View>
            <Field label="Поиск матчей" placeholder="Команда или турнир" value={matchSearch} onChangeText={setMatchSearch} />
            {visibleAssignments.length === 0 ? (
              <MutedText>
                {search ? 'По вашему запросу матчей нет.' : showArchive ? 'Архив пока пуст.' : 'Матчей к проведению нет.'}
              </MutedText>
            ) : null}
          </>
        ) : null}

        {visibleAssignments.map((match) => (
          <Pressable
            key={match.id}
            style={styles.matchRow}
            onPress={() => router.push(`/match/${match.id}`)}
          >
            <View style={styles.matchTeams}>
              <Text style={styles.matchTeam}>{match.homeTeamName}</Text>
              <Text style={styles.matchTeam}>{match.awayTeamName}</Text>
            </View>

            <View style={styles.matchMeta}>
              <Text style={styles.matchStatus}>
                {statusLabels[match.status] ?? match.status}
                {match.status !== 'Scheduled' && match.status !== 'Cancelled'
                  ? ` · ${match.homeScore}:${match.awayScore}`
                  : ''}
              </Text>
              <Text style={styles.matchTime}>{formatDateTime(match.scheduledTimeUtc)}</Text>
            </View>
          </Pressable>
        ))}

        {myMatches.data && myMatches.data.length > 0 ? (
          <Button
            title="Обновить назначения"
            variant="secondary"
            loading={myMatches.isRefetching}
            onPress={() => void myMatches.refetch()}
          />
        ) : null}
      </Card>

      <Card>
        <Text style={styles.heading}>Подключение</Text>
        <MutedText>
          Если матч уже открыт по ссылке или QR-коду — подключитесь к нему напрямую.
        </MutedText>
        <Button title="Подключиться к матчу" large onPress={() => router.push('/connect')} />
      </Card>

      <Card>
        <SectionTitle>Недавние матчи</SectionTitle>
        {recent.length === 0 ? (
          <MutedText>Здесь появятся матчи, которые вы открывали на этом устройстве.</MutedText>
        ) : (
          recent.map((item) => (
            <MatchRow
              key={item.match.id}
              match={item.match}
              teamName={teamName}
              meta={`Открыт ${formatDateTime(item.savedAt)}`}
              onPress={() => router.push(`/match/${item.match.id}`)}
            />
          ))
        )}
      </Card>

      <Button title="Сервер" variant="ghost" onPress={() => router.push('/settings')} />
    </Screen>
  )
}

const styles = StyleSheet.create({
  heading: {
    fontSize: fontSize.title,
    fontWeight: '700',
    color: colors.text,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  matchFilters: {
    flexDirection: 'row',
    gap: spacing(2),
  },
  matchFilter: {
    flex: 1,
  },
  matchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing(2),
    paddingVertical: spacing(2),
    paddingHorizontal: spacing(2),
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted ?? colors.surface,
  },
  matchTeams: {
    flex: 1,
    gap: 2,
  },
  matchTeam: {
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.text,
  },
  matchMeta: {
    alignItems: 'flex-end',
    gap: 2,
  },
  matchStatus: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.primary,
  },
  matchTime: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
})
