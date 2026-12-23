import type { GoalKind, ProtocolEvent, ProtocolEventType } from './types'

/** Момент события: с поправкой на часы устройства, у старых событий — клиентское время. */
export const eventTime = (event: ProtocolEvent) => Date.parse(event.occurredAtUtc ?? event.clientTimestampUtc)

export const isLifecycle = (type: ProtocolEventType) =>
  type === 'MatchStarted' ||
  type === 'MatchPaused' ||
  type === 'MatchResumed' ||
  type === 'PeriodEnded' ||
  type === 'PeriodStarted' ||
  type === 'MatchFinished'

export const isStatistic = (type: ProtocolEventType) =>
  type === 'Shot' || type === 'ShotOnTarget' || type === 'Foul' || type === 'Corner'

export interface ClockMark {
  period: number
  elapsedSeconds: number
}

/**
 * Игровое время каждого события — тот же расчёт, что у сервера (`MatchClock`): паузы внутри
 * периода не считаются, после перерыва часы нового периода идут с нуля.
 * У событий жизненного цикла и до начала матча отметки нет.
 */
export function clockMarks(events: ProtocolEvent[]): Map<string, ClockMark> {
  const marks = new Map<string, ClockMark>()
  let period = 0
  let periodStart = 0
  let pausedAt: number | null = null
  let pausedMs = 0
  let halftime = false

  for (const event of events) {
    const at = eventTime(event)

    switch (event.type) {
      case 'MatchStarted':
        period = 1
        periodStart = at
        pausedAt = null
        pausedMs = 0
        halftime = false
        break
      case 'MatchPaused':
        pausedAt ??= at
        break
      case 'PeriodEnded':
        pausedAt ??= at
        halftime = true
        break
      case 'MatchResumed':
        if (pausedAt !== null) pausedMs += Math.max(0, at - pausedAt)
        pausedAt = null
        break
      case 'PeriodStarted':
        period += 1
        periodStart = at
        pausedMs = 0
        pausedAt = halftime || pausedAt === null ? null : at
        halftime = false
        break
      case 'MatchFinished':
        break
      default: {
        if (period === 0) break
        const clockAt = pausedAt !== null && pausedAt < at ? pausedAt : at
        marks.set(event.id, { period, elapsedSeconds: Math.max(0, Math.floor((clockAt - periodStart - pausedMs) / 1000)) })
      }
    }
  }

  return marks
}

/** Минута события «как в футболе»: 0:00–0:59 — 1-я минута. */
export const displayMinute = (mark: ClockMark) => Math.floor(mark.elapsedSeconds / 60) + 1

interface PeriodRun {
  /** Отрезки идущих часов периода в реальном времени; у последнего конец может быть открыт. */
  runs: { from: number; to: number | null }[]
  /** Если часы периода так и не пошли (пауза) — момент начала периода. */
  start: number
}

/** Отрезки игрового времени по периодам — для перевода «тайм + минута» в момент времени. */
function periodRuns(events: ProtocolEvent[]): PeriodRun[] {
  const periods: PeriodRun[] = []
  let running = false
  let halftime = false

  const current = () => periods[periods.length - 1]
  const stop = (at: number) => {
    const last = current()?.runs.at(-1)
    if (running && last && last.to === null) last.to = at
    running = false
  }

  for (const event of events) {
    const at = eventTime(event)

    switch (event.type) {
      case 'MatchStarted':
        periods.push({ runs: [{ from: at, to: null }], start: at })
        running = true
        halftime = false
        break
      case 'MatchPaused':
        stop(at)
        break
      case 'PeriodEnded':
        stop(at)
        halftime = true
        break
      case 'MatchResumed':
        if (!running && current()) {
          current().runs.push({ from: at, to: null })
          running = true
        }
        break
      case 'PeriodStarted': {
        const startsRunning: boolean = running || halftime
        stop(at)
        periods.push({ runs: startsRunning ? [{ from: at, to: null }] : [], start: at })
        running = startsRunning
        halftime = false
        break
      }
      case 'MatchFinished':
        stop(at)
        break
    }
  }

  return periods
}

/** Сколько периодов матча уже начато — в них организатор может добавить событие. */
export const startedPeriods = (events: ProtocolEvent[]) => periodRuns(events).length

/**
 * Момент времени для события на минуте `minute` периода `period` — середина этой минуты
 * игрового времени. Сервер по нему посчитает ту же минуту (паузы учтены).
 */
export function timeForMinute(events: ProtocolEvent[], period: number, minute: number): Date | null {
  const run = periodRuns(events)[period - 1]
  if (!run) return null

  const minuteStart = (minute - 1) * 60_000
  const target = minuteStart + 30_000
  let played = 0

  for (const segment of run.runs) {
    const length = Math.max(0, (segment.to ?? Date.now()) - segment.from)
    if (played + length >= target) return new Date(segment.from + (target - played))
    played += length
  }

  // Последняя минута может быть неполной. Не переносим событие за перерыв или финальный свисток.
  if (minuteStart > played) return null
  const last = run.runs.at(-1)
  if (!last) return new Date(run.start)
  const end = last.to ?? Date.now()
  return new Date(Math.max(last.from, end - Math.min(1, played - minuteStart)))
}

const goalKindLabels: Record<GoalKind, string> = {
  Regular: 'Гол',
  Penalty: 'Гол с пенальти',
  Bonus: 'Бонусный гол',
}

export const eventTypeLabels: Record<ProtocolEventType, string> = {
  Goal: 'Гол',
  OwnGoal: 'Автогол',
  YellowCard: 'Жёлтая карточка',
  RedCard: 'Красная карточка',
  Substitution: 'Замена',
  GoalkeeperAssigned: 'Вратарь на матч',
  PenaltyMissed: 'Пенальти не забит',
  BonusBallStarted: 'Бонусный мяч',
  EventVoided: 'Отмена события',
  MatchStarted: 'Начало матча',
  MatchPaused: 'Пауза',
  MatchResumed: 'Продолжение',
  PeriodEnded: 'Конец периода',
  PeriodStarted: 'Начало периода',
  MatchFinished: 'Финальный свисток',
  Shot: 'Удар мимо',
  ShotOnTarget: 'Удар в створ',
  Foul: 'Фол',
  Corner: 'Угловой',
}

export function eventLabel(event: ProtocolEvent) {
  const label = event.type === 'Goal' && event.goalKind ? goalKindLabels[event.goalKind] : eventTypeLabels[event.type]
  return event.scoreValue === 2 ? `${label} ×2` : label
}

/** События, доступные в форме протокола. */
export type ProtocolChoice =
  | 'Goal'
  | 'PenaltyGoal'
  | 'BonusGoal'
  | 'OwnGoal'
  | 'PenaltyMissed'
  | 'YellowCard'
  | 'RedCard'
  | 'Substitution'
  | 'GoalkeeperAssigned'
  | 'Shot'
  | 'ShotOnTarget'
  | 'Foul'
  | 'Corner'

/** Тип события и вид гола на сервере для выбора в форме. */
export const choiceToEvent: Record<ProtocolChoice, { type: ProtocolEventType; goalKind: GoalKind | null }> = {
  Goal: { type: 'Goal', goalKind: 'Regular' },
  PenaltyGoal: { type: 'Goal', goalKind: 'Penalty' },
  BonusGoal: { type: 'Goal', goalKind: 'Bonus' },
  OwnGoal: { type: 'OwnGoal', goalKind: null },
  PenaltyMissed: { type: 'PenaltyMissed', goalKind: null },
  YellowCard: { type: 'YellowCard', goalKind: null },
  RedCard: { type: 'RedCard', goalKind: null },
  Substitution: { type: 'Substitution', goalKind: null },
  GoalkeeperAssigned: { type: 'GoalkeeperAssigned', goalKind: null },
  Shot: { type: 'Shot', goalKind: null },
  ShotOnTarget: { type: 'ShotOnTarget', goalKind: null },
  Foul: { type: 'Foul', goalKind: null },
  Corner: { type: 'Corner', goalKind: null },
}

export function eventChoice(event: ProtocolEvent): ProtocolChoice | undefined {
  const kind = event.type === 'Goal' ? event.goalKind ?? 'Regular' : null
  return (Object.keys(choiceToEvent) as ProtocolChoice[]).find((choice) => {
    const { type, goalKind } = choiceToEvent[choice]
    return type === event.type && goalKind === kind
  })
}
