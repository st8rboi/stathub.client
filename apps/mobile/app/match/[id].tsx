import { useLocalSearchParams, useRouter } from 'expo-router'
import { useRef, useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'

import { serverClockOffsetMs, serverNowMs } from '../../src/api/serverClock'
import type { MatchEvent } from '../../src/api/types'
import { useAuth } from '../../src/auth/AuthProvider'
import {
  computeScore,
  eventLabel,
  eventTypeLabels,
  formatEventTime,
  isLifecycleEvent,
  mergeEvents,
  periodNumbers,
  projectMatch,
  refereeProtocol,
} from '../../src/events/projection'
import { useMatchEvents, useMatchStateQuery } from '../../src/hooks/useMatchEvents'
import { useMatchRosters, type RosterPlayer } from '../../src/hooks/useMatchRosters'
import { useStageBans } from '../../src/hooks/useStageBans'
import { useTeamNames } from '../../src/hooks/useTeamNames'
import { formatClock, formatDateTime, shortId } from '../../src/match/format'
import { canEndPeriod, periodLabel, statusLabels, statusTones } from '../../src/match/status'
import { useMatchClock } from '../../src/match/useMatchClock'
import { forgetMatch } from '../../src/storage/recentMatches'
import { colors, fontSize, radius, spacing } from '../../src/theme'
import { ActionSheet } from '../../src/ui/ActionSheet'
import { Badge } from '../../src/ui/Badge'
import { Button } from '../../src/ui/Button'
import { Card, MutedText, SectionTitle } from '../../src/ui/Card'
import { Screen } from '../../src/ui/Screen'

/**
 * Что отмечает судья кнопкой «Гол»: вид гола, автогол или незабитый пенальти.
 * Автогол и незабитый пенальти — отдельные типы событий, остальное — `Goal` с видом.
 */
type GoalChoice = 'Regular' | 'Penalty' | 'OwnGoal' | 'PenaltyMissed'

/** Ассистента спрашиваем только у гола с игры: у пенальти и автогола его нет. */
const goalChoiceHasAssist = (choice: GoalChoice) => choice === 'Regular'

/** Диалоги на экране: Alert на web не работает, поэтому все подтверждения — нижним листом. */
type Sheet =
  | { kind: 'bonus-team' }
  | { kind: 'goal-kind' }
  | { kind: 'goal-team'; choice: GoalChoice }
  // teamId — команда игрока события: у автогола это соперник команды, которой засчитан гол.
  | { kind: 'goal-player'; teamId: string; choice: GoalChoice }
  | { kind: 'goal-assist'; teamId: string; scorerId: string; choice: GoalChoice }
  | { kind: 'keeper'; teamId: string }
  | { kind: 'card-team' }
  | { kind: 'card-player'; teamId: string }
  | { kind: 'card-type'; teamId: string; playerId?: string }
  | { kind: 'void'; event: MatchEvent }
  | { kind: 'end-period'; period: number }
  | { kind: 'finish' }

function clockHint(status: string): string {
  switch (status) {
    case 'InProgress':
      return 'Игровое время тайма'
    case 'Pause':
      return 'Пауза — время остановлено'
    case 'Halftime':
      return 'Итоговое время тайма'
    case 'Finished':
      return 'Матч завершён'
    case 'Cancelled':
      return 'Матч отменён'
    default:
      return 'Секундомер ещё не запущен'
  }
}

export default function MatchScreen() {
  const params = useLocalSearchParams<{ id: string }>()
  const id = params.id ?? ''
  const router = useRouter()

  const { status: authStatus } = useAuth()

  const [sheet, setSheet] = useState<Sheet | null>(null)
  const periodChangePending = useRef(false)
  const bonusPending = useRef(false)
  const goalTimestamp = useRef<string | undefined>(undefined)

  const stateQuery = useMatchStateQuery(id)
  const events = useMatchEvents(id, stateQuery.data)

  // Статус с учётом очереди: кнопки и секундомер реагируют сразу, даже без связи.
  const serverMatch = stateQuery.data?.match ?? stateQuery.cachedMatch
  const serverEventIds = new Set(stateQuery.data?.events.map((event) => event.id))
  const pendingEvents = events.pending.filter((event) => !serverEventIds.has(event.id))
  const match = serverMatch ? projectMatch(serverMatch, pendingEvents, serverClockOffsetMs()) : null

  const enqueuePeriodChange = async (type: 'PeriodEnded' | 'PeriodStarted') => {
    if (periodChangePending.current) return

    periodChangePending.current = true
    try {
      await events.enqueue({ type })
    } finally {
      periodChangePending.current = false
    }
  }

  const clock = useMatchClock(match ?? undefined)
  const teamLabel = useTeamNames(match ? [match.homeTeamId, match.awayTeamId] : [])
  const rosters = useMatchRosters(match ?? undefined)
  // Дисквалификации этапа: все хуки — до раннего return, иначе меняется их число при загрузке матча.
  const stageBans = useStageBans(match?.stageId ?? '')

  if (!match) {
    return (
      <Screen>
        <Card>
          {stateQuery.isPending ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.primary} />
              <MutedText>Загружаем матч…</MutedText>
            </View>
          ) : (
            <>
              <Text style={styles.error}>
                {stateQuery.error instanceof Error ? stateQuery.error.message : 'Матч не найден'}
              </Text>
              <Button title="Повторить" onPress={() => void stateQuery.refetch()} />
              <Button
                title="Подключиться по коду"
                variant="secondary"
                onPress={() => router.replace('/connect')}
              />
            </>
          )}
        </Card>
      </Screen>
    )
  }

  // Счёт — проекция протокола и очереди. Если протокола на устройстве нет (матч не успел
  // скачаться), к последнему известному счёту прибавляем только то, что отмечено здесь.
  const mergedEvents = mergeEvents(stateQuery.data?.events ?? [], events.pending, id, serverClockOffsetMs())
  const queuedScore = computeScore(match, mergedEvents, serverNowMs())
  const { bonus, doubled } = queuedScore
  const score = stateQuery.data
    ? queuedScore
    : { home: match.homeScore + queuedScore.home, away: match.awayScore + queuedScore.away }
  const periods = periodNumbers(mergedEvents)
  // Новые события сверху: отменить последнее можно без прокрутки вниз.
  const protocol = refereeProtocol(mergedEvents).reverse()
  const pendingIds = new Set(events.pending.map((event) => event.id))
  const eventsLocked = match.status === 'Finished' || match.status === 'Cancelled'
  // До стартового свистка голы и карточки сервер отклоняет: судья, видимо, забыл начать матч.
  const notStarted = match.status === 'Scheduled'

  const playerNameById = new Map(
    [...rosters.home, ...rosters.away].map((player) => [player.playerId, player.fullName]),
  )
  const playerName = (playerId: string) => playerNameById.get(playerId) ?? shortId(playerId)

  // Пометка дисквалифицированных: сервер отклонит событие, лучше предупредить заранее.
  const bannedPlayerIds = new Set((stageBans.data ?? []).map((ban) => ban.playerId))
  const playerLabel = (player: RosterPlayer) => {
    return bannedPlayerIds.has(player.playerId) ? `${player.fullName} · дисквалифицирован` : player.fullName
  }

  const rosterFor = (teamId: string): RosterPlayer[] =>
    teamId === match.homeTeamId ? rosters.home : rosters.away

  const describe = (event: MatchEvent): string => {
    if (event.type === 'EventVoided')
      return event.reason ? `Отмена: ${event.reason}` : 'Отмена события'

    if (event.type === 'PeriodStarted') return `Начало тайма ${periods.get(event.id) ?? ''}`.trim()
    if (isLifecycleEvent(event.type)) return eventTypeLabels[event.type]

    const team =
      event.teamId === match.homeTeamId
        ? teamLabel(match.homeTeamId)
        : event.teamId === match.awayTeamId
          ? teamLabel(match.awayTeamId)
          : ''

    const player = event.playerId ? playerName(event.playerId) : ''
    const assist = event.relatedPlayerId ? `ассист: ${playerName(event.relatedPlayerId)}` : ''

    const label = doubled.has(event.id) ? `${eventLabel(event)} ×2` : eventLabel(event)
    return [label, team, player, assist].filter(Boolean).join(' · ')
  }

  const opponentOf = (teamId: string) => (teamId === match.homeTeamId ? match.awayTeamId : match.homeTeamId)

  const enqueueGoal = (choice: GoalChoice, teamId: string, playerId?: string, assistId?: string) => {
    setSheet(null)

    if (choice === 'OwnGoal' || choice === 'PenaltyMissed') {
      void events.enqueue({ type: choice, teamId, playerId }, goalTimestamp.current)
      return
    }

    void events.enqueue(
      { type: 'Goal', teamId, playerId, relatedPlayerId: assistId, goalKind: choice },
      goalTimestamp.current,
    )
  }

  const teamOptions = (onSelect: (teamId: string) => void) => [
    { label: teamLabel(match.homeTeamId), onPress: () => onSelect(match.homeTeamId) },
    { label: teamLabel(match.awayTeamId), onPress: () => onSelect(match.awayTeamId) },
  ]

  const sheetContent = (() => {
    switch (sheet?.kind) {
      case 'keeper': {
        const { teamId } = sheet
        const roster = rosterFor(teamId)
        return {
          title: 'Вратарь на матч',
          message: roster.length ? teamLabel(teamId) : 'Состав команды пока недоступен.',
          options: roster.map((player) => ({
            label: playerLabel(player),
            player: { name: player.fullName, photoUrl: player.photoUrl },
            onPress: () => {
              setSheet(null)
              void events.enqueue({ type: 'GoalkeeperAssigned', teamId, playerId: player.playerId })
            },
          })),
        }
      }
      case 'bonus-team':
        return {
          title: 'Бонусный мяч',
          message: 'Кто взял мяч? Голы обеих команд идут за два до гола выбранной команды, конца тайма или истечения 3 минут.',
          options: teamOptions(async (teamId) => {
            setSheet(null)
            if (bonusPending.current || bonus || match.status !== 'InProgress') return
            bonusPending.current = true
            try {
              await events.enqueue({ type: 'BonusBallStarted', teamId })
            } finally {
              bonusPending.current = false
            }
          }),
        }
      case 'goal-kind':
        return {
          title: 'Гол',
          message: 'Что произошло?',
          options: [
            { label: 'Гол с игры', onPress: () => setSheet({ kind: 'goal-team', choice: 'Regular' }) },
            {
              label: 'Гол с пенальти',
              description: 'Без ассистента',
              onPress: () => setSheet({ kind: 'goal-team', choice: 'Penalty' }),
            },
            {
              label: 'Автогол',
              description: 'Засчитывается сопернику игрока',
              onPress: () => setSheet({ kind: 'goal-team', choice: 'OwnGoal' }),
            },
            {
              label: 'Пенальти не забит',
              description: 'Сейв или промах — на счёт не влияет',
              onPress: () => setSheet({ kind: 'goal-team', choice: 'PenaltyMissed' }),
            },
          ],
        }

      case 'goal-team': {
        const { choice } = sheet

        // Судья выбирает команду, которой засчитан гол; у автогола игрок — из команды соперника.
        return {
          title: choice === 'OwnGoal' ? 'Автогол' : choice === 'PenaltyMissed' ? 'Пенальти не забит' : 'Гол',
          message:
            choice === 'OwnGoal'
              ? 'Какой команде засчитать гол?'
              : choice === 'PenaltyMissed'
                ? 'Чей пенальти?'
                : 'Какая команда забила?',
          options: teamOptions((teamId) =>
            setSheet({ kind: 'goal-player', teamId: choice === 'OwnGoal' ? opponentOf(teamId) : teamId, choice }),
          ),
        }
      }

      case 'goal-player': {
        const { teamId, choice } = sheet
        const roster = rosterFor(teamId)

        return {
          title:
            choice === 'OwnGoal'
              ? 'Кто забил в свои ворота?'
              : choice === 'PenaltyMissed'
                ? 'Кто бил?'
                : 'Кто забил?',
          message:
            roster.length > 0
              ? teamLabel(teamId)
              : rosters.isLoading
                ? 'Загружаем состав…'
                : 'Состав команды не найден — можно отметить событие без игрока.',
          options: [
            ...roster.map((player) => ({
              label: playerLabel(player),
              player: { name: player.fullName, photoUrl: player.photoUrl },
              onPress: () => {
                // Ассистент необязателен, поэтому сначала спрашиваем второго игрока,
                // но всегда даём выбор «без ассистента».
                if (goalChoiceHasAssist(choice))
                  setSheet({ kind: 'goal-assist', teamId, scorerId: player.playerId, choice })
                else enqueueGoal(choice, teamId, player.playerId)
              },
            })),
            {
              label: 'Без автора',
              description:
                choice === 'PenaltyMissed'
                  ? 'Пенальти команды, без привязки к игроку'
                  : 'Гол в счёт команды, без привязки к игроку',
              onPress: () => enqueueGoal(choice, teamId),
            },
          ],
        }
      }

      case 'goal-assist': {
        const { teamId, scorerId, choice } = sheet
        const roster = rosterFor(teamId).filter((player) => player.playerId !== scorerId)

        return {
          title: 'Ассистент',
          message:
            roster.length > 0
              ? `Кто отдал передачу? ${playerName(scorerId)}`
              : 'Состав не найден — ассистента можно не указывать.',
          options: [
            ...roster.map((player) => ({
              label: playerLabel(player),
              player: { name: player.fullName, photoUrl: player.photoUrl },
              onPress: () => enqueueGoal(choice, teamId, scorerId, player.playerId),
            })),
            {
              label: 'Без ассистента',
              onPress: () => enqueueGoal(choice, teamId, scorerId),
            },
          ],
        }
      }

      case 'card-team':
        return {
          title: 'Карточка',
          message: 'Кому показываем карточку?',
          options: teamOptions((teamId) => setSheet({ kind: 'card-player', teamId })),
        }

      case 'card-player': {
        const { teamId } = sheet
        const roster = rosterFor(teamId)

        return {
          title: 'Кому карточка?',
          message:
            roster.length > 0
              ? teamLabel(teamId)
              : rosters.isLoading
                ? 'Загружаем состав…'
                : 'Состав команды не найден — карточка уйдёт команде.',
          options: [
            ...roster.map((player) => ({
              label: playerLabel(player),
              player: { name: player.fullName, photoUrl: player.photoUrl },
              onPress: () => setSheet({ kind: 'card-type', teamId, playerId: player.playerId }),
            })),
            {
              label: 'Без автора',
              description: 'Карточка в зачёт команды, без привязки к игроку',
              onPress: () => setSheet({ kind: 'card-type', teamId }),
            },
          ],
        }
      }

      case 'card-type': {
        const { teamId, playerId } = sheet

        return {
          title: 'Карточка',
          message: `Какая карточка? ${teamLabel(teamId)}`,
          options: [
            {
              label: 'Жёлтая',
              onPress: () => {
                setSheet(null)
                void events.enqueue({ type: 'YellowCard', teamId, playerId })
              },
            },
            {
              label: 'Красная',
              onPress: () => {
                setSheet(null)
                void events.enqueue({ type: 'RedCard', teamId, playerId })
              },
            },
          ],
        }
      }

      case 'void': {
        const { event } = sheet

        return {
          title: 'Отменить событие?',
          message: `${describe(event)} — останется в протоколе зачёркнутым.`,
          options: [
            {
              label: 'Отменить событие',
              destructive: true,
              onPress: () => {
                setSheet(null)
                void events.enqueue({
                  type: 'EventVoided',
                  targetEventId: event.id,
                  reason: 'отменено судьёй',
                })
              },
            },
          ],
        }
      }

      case 'end-period': {
        if (match.currentPeriod !== sheet.period || !canEndPeriod(match)) return null

        const label = `Закончить ${sheet.period}-й тайм`
        return {
          title: `${label}?`,
          message: 'Секундомер остановится, и матч перейдёт на перерыв.',
          options: [
            {
              label,
              onPress: () => {
                setSheet(null)
                void enqueuePeriodChange('PeriodEnded')
              },
            },
          ],
        }
      }

      case 'finish':
        return {
          title: 'Завершить матч?',
          message: 'После завершения судья не сможет изменить статус и протокол — исправить его сможет только организатор. Без связи матч завершится на устройстве, а на сервер уйдёт вместе с очередью.',
          options: [
            {
              label: 'Завершить матч',
              destructive: true,
              onPress: () => {
                setSheet(null)
                void events.enqueue({ type: 'MatchFinished' })
              },
            },
          ],
        }

      default:
        return null
    }
  })()

  const syncProblem = events.storageError ?? events.problem?.message ?? null

  const syncStatus = syncProblem
    ? `${syncProblem} В очереди: ${events.pending.length}.`
    : events.pending.length > 0
      ? events.isSending
        ? 'Отправляем события на сервер…'
        : `В очереди: ${events.pending.length}`
      : 'Все события отправлены.'

  return (
    <>
      <Screen onRefresh={() => void stateQuery.refetch()} refreshing={stateQuery.isRefetching}>
        {stateQuery.isError ? (
          <Card style={styles.warningCard}>
            <Text style={styles.warningTitle}>Нет связи с сервером</Text>
            <MutedText>
              Показаны последние известные данные. Отмеченные события сохраняются на устройстве
              и уйдут на сервер, когда связь появится.
            </MutedText>
            <Button title="Обновить" variant="secondary" onPress={() => void stateQuery.refetch()} />
          </Card>
        ) : null}

        {authStatus === 'anonymous' || events.problem?.kind === 'session' ? (
          <Card style={styles.warningCard}>
            <Text style={styles.warningTitle}>Нужно войти заново</Text>
            <MutedText>
              Сессия истекла. Вести матч можно и дальше: все события сохраняются на устройстве
              и уйдут на сервер после входа.
            </MutedText>
            <Button title="Войти" variant="secondary" onPress={() => router.push('/login')} />
          </Card>
        ) : null}

        {events.rejected.map(({ event, reason }) => (
          <Card key={event.id} style={styles.warningCard}>
            <Text style={styles.warningTitle}>Сервер не принял: {eventLabel(event)}</Text>
            <MutedText>{reason}</MutedText>
            <Button
              title="Понятно"
              variant="secondary"
              onPress={() => void events.dismissRejected(event.id)}
            />
          </Card>
        ))}

        <Card>
          <View style={styles.rowBetween}>
            <Badge label={statusLabels[match.status]} tone={statusTones[match.status]} />
            <Text style={styles.period}>{periodLabel(match)}</Text>
          </View>

          <View style={styles.scoreRow}>
            <Text style={styles.teamTitle} numberOfLines={2}>
              {teamLabel(match.homeTeamId)}
            </Text>

            <Text style={styles.score}>
              {score.home} : {score.away}
            </Text>

            <Text style={[styles.teamTitle, styles.teamRight]} numberOfLines={2}>
              {teamLabel(match.awayTeamId)}
            </Text>
          </View>

          {!eventsLocked && [match.homeTeamId, match.awayTeamId].map((teamId) => {
            const keeper = protocol.find((item) => item.type === 'GoalkeeperAssigned' && item.teamId === teamId && !item.isVoided)
            return (
              <Button key={teamId} compact variant="secondary"
                title={`Вратарь · ${teamLabel(teamId)} · ${keeper?.playerId ? playerName(keeper.playerId) : 'Выбрать'}`}
                onPress={() => setSheet({ kind: 'keeper', teamId })}
              />
            )
          })}

          <View style={styles.clockBox}>
            <Text style={styles.clock}>
              {clock.elapsedMs === null ? '—' : formatClock(clock.elapsedMs)}
            </Text>
            <Text style={styles.clockHint}>{clockHint(match.status)}</Text>
          </View>

          {bonus ? (
            <View style={styles.bonusRow}>
              <View style={styles.bonusTeam}>
                <Text style={styles.bonusLabel}>Бонусный мяч ×2</Text>
                <Text style={styles.eventTitle} numberOfLines={2}>{teamLabel(bonus.teamId)}</Text>
              </View>
              <Text style={styles.bonusTime}>{formatClock(bonus.seconds * 1000)}</Text>
            </View>
          ) : null}

          {canEndPeriod(match) ? (
            <Button
              title={`Закончить ${match.currentPeriod}-й тайм`}
              compact
              onPress={() => setSheet({ kind: 'end-period', period: match.currentPeriod })}
            />
          ) : null}

          {match.status === 'Halftime' ? (
            <Button
              title={`Начать ${match.currentPeriod + 1}-й тайм`}
              compact
              onPress={() => void enqueuePeriodChange('PeriodStarted')}
            />
          ) : null}

          <View style={styles.controlsRow}>
            {match.status === 'Scheduled' ? (
              <Button
                title="Начать матч"
                compact
                style={styles.controlButton}
                onPress={() => void events.enqueue({ type: 'MatchStarted' })}
              />
            ) : null}

            {match.status === 'InProgress' ? (
              <Button
                title="Пауза"
                variant="secondary"
                compact
                style={styles.controlButton}
                onPress={() => void events.enqueue({ type: 'MatchPaused' })}
              />
            ) : null}

            {match.status === 'Pause' ? (
              <Button
                title="Продолжить"
                compact
                style={styles.controlButton}
                onPress={() => void events.enqueue({ type: 'MatchResumed' })}
              />
            ) : null}

            {match.status === 'InProgress' || match.status === 'Pause' || match.status === 'Halftime' ? (
              <Button
                title="Завершить"
                variant="danger"
                compact
                style={styles.controlButton}
                onPress={() => setSheet({ kind: 'finish' })}
              />
            ) : null}
          </View>

          {match.status === 'Finished' ? (
            <MutedText>Матч завершён — протокол закрыт. Исправить его может только организатор.</MutedText>
          ) : null}

          {match.status === 'Cancelled' ? (
            <MutedText>Матч отменён организатором — события в него больше не принимаются.</MutedText>
          ) : null}
        </Card>

        <Card>
          <SectionTitle>События</SectionTitle>

          <View style={styles.actionRow}>
            <Button
              title={bonus ? 'Гол ×2' : 'Гол'}
              compact
              style={styles.actionButton}
              disabled={eventsLocked || notStarted}
              onPress={() => {
                // На последних секундах выбор автора и ассистента может занять дольше остатка бонуса.
                goalTimestamp.current = new Date().toISOString()
                setSheet({ kind: 'goal-kind' })
              }}
            />
            <Button
              title="Карточка"
              variant="secondary"
              compact
              style={styles.actionButton}
              disabled={eventsLocked || notStarted}
              onPress={() => setSheet({ kind: 'card-team' })}
            />
          </View>

          {match.bonusGoalEnabled && !bonus && !eventsLocked ? (
            <Button
              title="Бонусный мяч"
              compact
              variant="secondary"
              style={styles.bonusButton}
              disabled={match.status !== 'InProgress'}
              onPress={() => setSheet({ kind: 'bonus-team' })}
            />
          ) : null}

          {notStarted ? (
            <MutedText>Сначала начните матч — до стартового свистка сервер голы и карточки не примет.</MutedText>
          ) : null}

          <Text style={[styles.syncStatus, syncProblem ? styles.syncError : null]}>
            {syncStatus}
          </Text>
        </Card>

        <Card>
          <SectionTitle>Протокол</SectionTitle>
          {protocol.length === 0 ? (
            <MutedText>Событий пока нет. Гол и карточка отмечаются кнопками выше.</MutedText>
          ) : (
            protocol.map((event) => (
              <View key={event.id} style={styles.eventRow}>
                <View style={styles.eventText}>
                  <Text style={[styles.eventTitle, event.isVoided && styles.eventVoided]}>
                    {describe(event)}
                    {pendingIds.has(event.id) ? ' · в очереди' : ''}
                  </Text>
                  <Text style={styles.eventMeta}>{formatEventTime(event.occurredAtUtc)}</Text>
                  {event.reviewNote ? <Text style={styles.syncError}>{event.reviewNote}</Text> : null}
                </View>

                {!event.isVoided && event.type !== 'EventVoided' && !isLifecycleEvent(event.type) && !eventsLocked ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => setSheet({ kind: 'void', event })}
                    style={({ pressed }) => [styles.voidButton, pressed && styles.voidButtonPressed]}
                  >
                    <Text style={styles.voidButtonLabel}>Отменить</Text>
                  </Pressable>
                ) : null}
              </View>
            ))
          )}
        </Card>

        <Card>
          <SectionTitle>Матч</SectionTitle>
          <DetailRow label="Начало" value={formatDateTime(match.scheduledTimeUtc)} />
          <DetailRow label="Стартовал" value={formatDateTime(match.startedAtUtc)} />
          <DetailRow
            label="Регламент"
            value={`${match.periodsCount} × ${match.periodDurationMinutes} мин`}
          />
          <DetailRow label="Доп. время" value={match.extraTimeEnabled ? 'Да' : 'Нет'} />
          <DetailRow label="Пенальти" value={match.penaltyShootoutEnabled ? 'Да' : 'Нет'} />
          <DetailRow label="Бонусный мяч" value={match.bonusGoalEnabled ? 'Да' : 'Нет'} />
          <DetailRow label="Этап" value={match.stageId} mono />
          <DetailRow label="Код матча" value={match.id} mono />
        </Card>

        <Button
          title="Убрать из недавних"
          variant="ghost"
          onPress={() => {
            void forgetMatch(match.id).then(() => router.replace('/'))
          }}
        />
      </Screen>

      {sheetContent ? (
        <ActionSheet
          title={sheetContent.title}
          message={sheetContent.message}
          options={sheetContent.options}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </>
  )
}

function DetailRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text selectable style={[styles.detailValue, mono && styles.mono]}>
        {value}
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    gap: spacing(3),
    paddingVertical: spacing(6),
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing(2),
  },
  period: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.textMuted,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing(2),
  },
  teamTitle: {
    flex: 1,
    fontSize: fontSize.body,
    fontWeight: '600',
    color: colors.text,
  },
  teamRight: {
    textAlign: 'right',
  },
  score: {
    fontSize: 40,
    fontWeight: '800',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  bonusButton: {
    backgroundColor: colors.warningSurface,
    borderColor: colors.warning,
  },
  bonusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.warningSurface,
    borderRadius: radius.md,
    padding: spacing(3),
    gap: spacing(3),
  },
  bonusTeam: { flex: 1 },
  bonusLabel: { fontSize: fontSize.body, fontWeight: '700', color: colors.warning },
  bonusTime: { fontSize: fontSize.big, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  clockBox: {
    alignItems: 'center',
    gap: spacing(1),
    paddingVertical: spacing(2),
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  clock: {
    fontSize: fontSize.clock,
    fontWeight: '800',
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  clockHint: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  controlsRow: {
    flexDirection: 'row',
    gap: spacing(2),
  },
  controlButton: {
    flex: 1,
  },
  actionRow: {
    flexDirection: 'row',
    gap: spacing(2),
  },
  actionButton: {
    flex: 1,
  },
  syncStatus: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  syncError: {
    color: colors.warning,
  },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing(2),
    paddingVertical: spacing(1),
  },
  eventText: {
    flexShrink: 1,
    gap: 2,
  },
  eventTitle: {
    fontSize: fontSize.body,
    color: colors.text,
  },
  eventVoided: {
    textDecorationLine: 'line-through',
    color: colors.textMuted,
  },
  eventMeta: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
  },
  voidButton: {
    paddingHorizontal: spacing(3),
    paddingVertical: spacing(2),
    borderRadius: radius.sm,
    backgroundColor: colors.dangerSurface,
  },
  voidButtonPressed: {
    opacity: 0.7,
  },
  voidButtonLabel: {
    fontSize: fontSize.caption,
    fontWeight: '600',
    color: colors.danger,
  },
  warningCard: {
    borderColor: colors.warning,
    backgroundColor: colors.warningSurface,
  },
  warningTitle: {
    fontSize: fontSize.body,
    fontWeight: '700',
    color: colors.warning,
  },
  error: {
    fontSize: fontSize.body,
    lineHeight: 21,
    color: colors.danger,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing(3),
  },
  detailLabel: {
    fontSize: fontSize.caption,
    color: colors.textMuted,
    paddingTop: 2,
  },
  detailValue: {
    flexShrink: 1,
    fontSize: fontSize.body,
    color: colors.text,
    textAlign: 'right',
  },
  mono: {
    fontSize: fontSize.caption,
    fontFamily: 'monospace',
  },
})
