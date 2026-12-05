import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'

import { useStageMatchesQuery } from '../../src/hooks/useMatch'
import { useTeamNames } from '../../src/hooks/useTeamNames'
import { MatchRow } from '../../src/match/MatchRow'
import { isTerminal } from '../../src/match/status'
import { colors, fontSize, spacing } from '../../src/theme'
import { Button } from '../../src/ui/Button'
import { Card, MutedText } from '../../src/ui/Card'
import { Field } from '../../src/ui/Field'
import { Screen } from '../../src/ui/Screen'

export default function StageMatchesScreen() {
  const params = useLocalSearchParams<{ stageId: string }>()
  const stageId = params.stageId ?? ''
  const router = useRouter()
  const query = useStageMatchesQuery(stageId)
  const [matchSearch, setMatchSearch] = useState('')
  const [showArchive, setShowArchive] = useState(false)
  const matches = query.data ?? []

  // Названия команд для всего списка сразу: матч хранит только идентификаторы.
  const teamName = useTeamNames(matches.flatMap((match) => [match.homeTeamId, match.awayTeamId]))

  const search = matchSearch.trim().toLocaleLowerCase('ru-RU').replaceAll('ё', 'е')
  const today = new Date().setHours(0, 0, 0, 0)
  const visibleMatches = matches
    .map((match) => {
      const time = Date.parse(match.scheduledTimeUtc)
      const archived = isTerminal(match)
      const priority = archived ? 3 : match.status !== 'Scheduled' ? 0 : time >= today ? 1 : 2
      return { match, time, priority, archived }
    })
    .filter(({ match, archived }) => {
      const names = `${teamName(match.homeTeamId)} ${teamName(match.awayTeamId)}`
        .toLocaleLowerCase('ru-RU')
        .replaceAll('ё', 'е')
      return archived === showArchive && names.includes(search)
    })
    .sort((left, right) => {
      const dateOrder = left.time - right.time
      return left.priority - right.priority || (left.priority === 1 ? dateOrder : -dateOrder)
    })

  return (
    <Screen onRefresh={() => void query.refetch()} refreshing={query.isRefetching}>
      {query.isPending ? <ActivityIndicator color={colors.primary} /> : null}

      {query.isError ? (
        <Card>
          <Text style={styles.error}>
            {query.error instanceof Error ? query.error.message : 'Не удалось загрузить матчи этапа'}
          </Text>
          <Button title="Повторить" onPress={() => void query.refetch()} />
        </Card>
      ) : null}

      {query.data?.length === 0 ? (
        <Card>
          <MutedText>На этом этапе матчей ещё нет. Их создаёт организатор или вы через «Создать матч».</MutedText>
        </Card>
      ) : null}

      {matches.length > 0 ? (
        <Card>
          <View style={styles.filters}>
            <Button
              title="К проведению"
              variant={showArchive ? 'secondary' : 'primary'}
              compact
              style={styles.filter}
              onPress={() => setShowArchive(false)}
            />
            <Button
              title="Архив"
              variant={showArchive ? 'primary' : 'secondary'}
              compact
              style={styles.filter}
              onPress={() => setShowArchive(true)}
            />
          </View>
          <Field label="Поиск матчей" placeholder="Название команды" value={matchSearch} onChangeText={setMatchSearch} />
          {visibleMatches.length === 0 ? (
            <MutedText>
              {search ? 'По вашему запросу матчей нет.' : showArchive ? 'Архив пока пуст.' : 'Матчей к проведению нет.'}
            </MutedText>
          ) : null}
        </Card>
      ) : null}

      {visibleMatches.map(({ match }) => (
        <MatchRow
          key={match.id}
          match={match}
          teamName={teamName}
          onPress={() => router.push(`/match/${match.id}`)}
        />
      ))}
    </Screen>
  )
}

const styles = StyleSheet.create({
  filters: {
    flexDirection: 'row',
    gap: spacing(2),
  },
  filter: {
    flex: 1,
  },
  error: {
    fontSize: fontSize.body,
    lineHeight: 21,
    color: colors.danger,
  },
})
