/**
 * Демо оверлея без сервера: /overlay.html?demo — идёт первый тайм с 04:50, каждые 12 секунд новое
 * событие (гол, жёлтая, красная, автогол), на 05:00 выезжает плашка статистики.
 * Удобно выставить положение оверлея в приложении трансляции.
 * ?demo&bonus — бонус у гостей, гол хозяев не останавливает отсчёт, гол гостей завершает его.
 * ?demo&break — перерыв после первого тайма с окном статистики.
 * ?demo&pre — матч ещё не начат (превью снизу), через 10 секунд судья начинает его и выезжает табло.
 * ?demo&bg — с подложкой-газоном, для скриншотов. Грузится отдельным чанком только в демо.
 */
import type { GoalKind, PublicEvent, PublicMatchPage } from '@/api/types'
import type { MatchSource } from './main'

const svg = (body: string) => 'data:image/svg+xml,' + encodeURIComponent(body)

const crest = (fill: string, letter: string) =>
  svg(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path d="M20 2 36 7v13c0 9-7 15-16 18C11 35 4 29 4 20V7z" fill="${fill}" stroke="#fff" stroke-width="2"/><text x="20" y="26" font-family="Arial" font-weight="700" font-size="15" fill="#fff" text-anchor="middle">${letter}</text></svg>`,
  )

const photo = (shirt: string) =>
  svg(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7d8aa0"/><stop offset="1" stop-color="#3a4558"/></linearGradient></defs><rect width="100" height="100" fill="url(#g)"/><circle cx="50" cy="40" r="17" fill="#d9c2ad"/><path d="M50 22c-11 0-17 7-17 14 6-5 26-5 34 0 0-7-6-14-17-14z" fill="#3b2a20"/><path d="M14 100c2-22 17-32 36-32s34 10 36 32z" fill="${shirt}"/></svg>`,
  )

const HOME = { id: 'home', name: 'Динамо', logo: crest('#1d4fa3', 'Д'), shirt: '#1d4fa3' }
const AWAY = { id: 'away', name: 'Спартак-2', logo: crest('#c8102e', 'С'), shirt: '#c8102e' }

const SCRIPT: {
  type: string
  team: typeof HOME
  player: string
  withPhoto: boolean
  goalKind?: GoalKind
}[] = [
  { type: 'Goal', team: HOME, player: 'Сажин Алексей Николаевич', withPhoto: true },
  { type: 'Goal', team: AWAY, player: 'Ломов Артём', withPhoto: true, goalKind: 'Penalty' },
  { type: 'YellowCard', team: AWAY, player: 'Белоусов Никита', withPhoto: true },
  { type: 'RedCard', team: AWAY, player: 'Константинопольский Илья', withPhoto: false },
  { type: 'OwnGoal', team: AWAY, player: 'Ким Виктор', withPhoto: true },
  { type: 'Goal', team: HOME, player: 'Орлов Денис', withPhoto: false, goalKind: 'Bonus' },
]

const STEP_MS = 12_000
const PERIOD_MINUTES = 25
const PRE_START_MS = 10_000

const LEAGUE_LOGO = svg(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#0a1322"/><circle cx="20" cy="20" r="14" fill="none" stroke="#2e7dff" stroke-width="2.5"/><text x="20" y="25" font-family="Arial" font-weight="700" font-size="12" fill="#fff" text-anchor="middle">ЛБ</text></svg>',
)

export function createDemoSource(withBackground: boolean, halftime: boolean, preMatch = false): MatchSource {
  if (withBackground) {
    document.body.style.background =
      'radial-gradient(ellipse at 50% 40%, transparent 30%, rgb(0 0 0 / 55%) 100%), repeating-linear-gradient(90deg, #2f7a3a 0 8rem, #34853f 8rem 16rem)'
  }

  const nowMs = Date.now()
  // Перерыв: тайм отыгран полностью, пауза идёт уже минуту. Превью: матч начнётся через PRE_START_MS.
  // Иначе первый тайм на 04:50.
  const pausedMs = halftime ? nowMs - 60_000 : null
  const periodStartedMs = halftime
    ? pausedMs! - PERIOD_MINUTES * 60_000
    : preMatch
      ? nowMs + PRE_START_MS
      : nowMs - (4 * 60 + 50) * 1000
  let started = !preMatch
  const events: PublicEvent[] = []
  const withBonus = !halftime && !preMatch && new URLSearchParams(location.search).has('bonus')
  const expiresAtUtc = new Date(nowMs + 180_000).toISOString()
  let listener: (() => void) | null = null
  let step = 0

  const page = (): PublicMatchPage => {
    let homeScore = 0
    let awayScore = 0
    for (const event of events) {
      if (event.type !== 'Goal' && event.type !== 'OwnGoal') continue
      // Автогол засчитывается сопернику команды игрока.
      const homeScores = (event.teamId === HOME.id) === (event.type === 'Goal')
      // Бонусный мяч идёт в счёт за два.
      const weight = event.scoreValue ?? (event.goalKind === 'Bonus' ? 2 : 1)
      if (homeScores) homeScore += weight
      else awayScore += weight
    }

    return {
      match: {
        id: 'demo',
        stageId: 'demo',
        stageName: '5 тур',
        tournamentName: 'Сезон 2026',
        leagueName: 'Лига Банзай',
        leagueSlug: 'demo',
        leagueLogoUrl: LEAGUE_LOGO,
        homeTeamId: HOME.id,
        homeTeamName: HOME.name,
        homeTeamLogoUrl: HOME.logo,
        awayTeamId: AWAY.id,
        awayTeamName: AWAY.name,
        awayTeamLogoUrl: AWAY.logo,
        status: !started ? 'Scheduled' : halftime ? 'Halftime' : 'InProgress',
        homeScore,
        awayScore,
        currentPeriod: 1,
        periodsCount: 2,
        scheduledTimeUtc: new Date(periodStartedMs).toISOString(),
        startedAtUtc: started ? new Date(periodStartedMs).toISOString() : null,
        periodStartedAtUtc: started ? new Date(periodStartedMs).toISOString() : null,
        pausedAtUtc: pausedMs ? new Date(pausedMs).toISOString() : null,
        periodPausedMilliseconds: 0,
        periodDurationMinutes: PERIOD_MINUTES,
        divisionName: null,
      },
      events: [...events],
      bonusBall: withBonus && step < 2 ? { teamId: AWAY.id, expiresAtUtc } : null,
      // Статистика растёт с каждым событием демо.
      statistics: {
        home: {
          shots: 4 + step * 2,
          shotsOnTarget: 2 + step,
          fouls: 3 + step,
          corners: 2 + (step >> 1),
          expectedGoals: 0.4 + step * 0.27,
        },
        away: {
          shots: 3 + step,
          shotsOnTarget: 1 + (step >> 1),
          fouls: 5 + step,
          corners: 1 + (step >> 1),
          expectedGoals: 0.2 + step * 0.11,
        },
      },
    }
  }

  const fire = () => {
    const item = SCRIPT[step % SCRIPT.length]
    step += 1
    events.push({
      id: `demo-${step}`,
      type: item.type,
      teamId: item.team.id,
      teamName: item.team.name,
      playerName: item.player,
      goalKind: item.goalKind ?? null,
      scoreValue: withBonus && step <= 2 ? 2 : undefined,
      playerPhotoUrl: item.withPhoto ? photo(item.team.shirt) : null,
      occurredAtUtc: new Date().toISOString(),
      isVoided: false,
      reason: null,
      period: 1,
      elapsedSeconds: Math.floor(((pausedMs ?? Date.now()) - periodStartedMs) / 1000),
    })
    listener?.()
  }

  // В перерыве события не идут: тайм уже сыгран, счёт и статистика накоплены заранее.
  if (halftime) for (let i = 0; i < 5; i += 1) fire()

  return {
    load: async () => page(),
    subscribe(onChange) {
      listener = onChange
      if (halftime) return
      const run = () => {
        setTimeout(fire, 2500)
        setInterval(fire, STEP_MS)
      }
      if (started) return run()
      setTimeout(() => {
        started = true
        onChange()
        run()
      }, PRE_START_MS)
    },
  }
}
