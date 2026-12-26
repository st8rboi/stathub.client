/**
 * Трансляционный оверлей: /overlay.html?match=<номер матча> (старые ссылки с Id тоже работают).
 * Без React и роутера — DOM строится один раз, дальше меняется только изменившийся текст.
 * Источник истины — REST витрины; SignalR лишь сигналит «перечитай», опрос страхует разрыв.
 * Демо без сервера: /overlay.html?demo (с подложкой-газоном: ?demo&bg, перерыв: ?demo&break,
 * превью до начала матча: ?demo&pre — через 10 секунд «судья» начинает матч).
 * До начала матча вместо табло снизу по центру висит превью: команды и логотип лиги.
 * Если статистику ведут: на 5:00, 10:00, … часов матча под табло выезжает плашка статистики,
 * а в перерыве между таймами по центру висит окно со статистикой тайма.
 */
import './overlay.css'
import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr'
import { ApiError } from '@/api/client'
import { publicApi } from '@/api/publicApi'
import type { PublicEvent, PublicMatch, PublicMatchPage, PublicMatchStatistics, PublicTeamStats } from '@/api/types'
import { competitionLabel, formatTime, isLiveMatch, periodElapsedSeconds } from '@/labels'

export type MatchSource = {
  load(): Promise<PublicMatchPage>
  /** Вызывает onChange, когда данные матча могли измениться. */
  subscribe(onChange: () => void): void
}

/** Сколько плашка висит на экране. */
const CARD_VISIBLE_MS = 8000
const CARD_OUT_MS = 450
const CARD_GAP_MS = 400
/** Если событий накопилось много (пропадала сеть), показываем только последние. */
const MAX_QUEUE = 3
const POLL_LIVE_MS = 15_000
const POLL_IDLE_MS = 60_000
const RETRY_MS = 5_000
/** Плашка статистики выезжает на каждой 5-й минуте часов матча и висит 15 секунд. */
const STATS_EVERY_SECONDS = 5 * 60
const STATS_VISIBLE_MS = 15_000
const STAT_ROWS: { key: keyof PublicTeamStats; short?: string; full: string }[] = [
  { key: 'expectedGoals', short: 'xG', full: 'Ожидаемые голы (xG)' },
  { key: 'shots', short: 'Удары', full: 'Удары' },
  { key: 'shotsOnTarget', short: 'Удары в створ', full: 'Удары в створ' },
  { key: 'corners', full: 'Угловые' },
  { key: 'fouls', full: 'Фолы' },
]

const statRowsHtml = (label: 'short' | 'full') =>
  STAT_ROWS.filter((row) => row[label]).map(
    (row) => `
      <div class="st-row" data-stat="${row.key}">
        <div class="st-values"><b></b><span>${row[label]}</span><b></b></div>
        <div class="st-bars"><i><u></u></i><i><u></u></i></div>
      </div>`,
  ).join('')

// Геометрия мяча совпадает с MatchEventIcon в публичном протоколе.
const BALL_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true">
  <clipPath id="overlay-event-ball"><circle cx="12" cy="12" r="10"/></clipPath>
  <circle cx="12" cy="12" r="10" fill="var(--panel)"/>
  <g clip-path="url(#overlay-event-ball)" fill="currentColor">
    <path d="M12 8.3 15.52 10.86 14.17 14.99H9.83L8.48 10.86Z"/>
    <path d="M20.11 .84 21.42 4.86 18 7.35 14.57 4.86 15.88 .84ZM25.12 16.26 21.7 18.75 18.28 16.26 19.58 12.24H23.82ZM12 25.8 8.58 23.31 9.88 19.29H14.12L15.42 23.31ZM-1.12 16.26 .18 12.24H4.42L5.72 16.26 2.3 18.75ZM3.89 .84H8.12L9.43 4.86 6 7.35 2.58 4.86Z"/>
    <path d="M12 8.3V4.4M15.52 10.86 19.23 9.65M14.17 14.99 16.47 18.15M9.83 14.99 7.53 18.15M8.48 10.86 4.77 9.65" fill="none" stroke="currentColor" stroke-width="1.2"/>
  </g>
  <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="1.6"/>
</svg>`

type CardKind = 'goal' | 'own-goal' | 'yellow' | 'red'

const CARD_KINDS: Record<string, CardKind> = {
  Goal: 'goal',
  OwnGoal: 'own-goal',
  YellowCard: 'yellow',
  RedCard: 'red',
}

const CARD_TAGS: Record<CardKind, string> = {
  goal: 'Гол',
  'own-goal': 'Автогол',
  yellow: 'Жёлтая карточка',
  red: 'Красная карточка',
}

/** Подпись гола по его виду; обычный гол и старые события без вида — просто «Гол». */
const GOAL_KIND_TAGS: Record<string, string> = {
  Penalty: 'Гол с пенальти',
  Bonus: 'Бонусный мяч',
}

function cardTag(kind: CardKind, event: PublicEvent): string {
  if (kind === 'goal' && event.goalKind) return GOAL_KIND_TAGS[event.goalKind] ?? CARD_TAGS.goal
  return CARD_TAGS[kind]
}

function cardIcon(kind: CardKind, { goalKind, scoreValue }: PublicEvent): string {
  if (kind === 'yellow' || kind === 'red') return '<span class="l3-card" aria-hidden="true"></span>'
  if (scoreValue === 2 || goalKind === 'Bonus') {
    return `${BALL_ICON}<span class="l3-ball-mark l3-ball-mark--bonus" aria-hidden="true">×2</span>`
  }
  if (kind === 'goal' && goalKind === 'Penalty') {
    return `${BALL_ICON}<span class="l3-ball-mark" aria-hidden="true">П</span>`
  }
  return BALL_ICON
}

type Card = {
  id: string
  kind: CardKind
  tag: string
  icon: string
  teamLogoUrl: string | null
  playerName: string
  assistName: string | null
  photoUrl: string | null
}

// ---------- DOM ----------

const root = document.getElementById('overlay')!

root.innerHTML = `
  <div class="bug">
    <div class="bug-row">
      <div class="bug-team"><img class="bug-logo" alt="" hidden><span data-ref="homeName"></span></div>
      <div class="bug-score"><b data-ref="homeScore"></b><i></i><b data-ref="awayScore"></b></div>
      <div class="bug-team bug-team--away"><span data-ref="awayName"></span><img class="bug-logo" alt="" hidden></div>
      <div class="bug-clock"><small data-ref="period"></small><span data-ref="time"></span></div>
    </div>
    <div class="bug-accent"></div>
    <div class="bug-bonus" data-ref="bonus" hidden>
      <b>×2</b>
      <div><small>Бонусный мяч</small><strong data-ref="bonusTeam"></strong></div>
      <time data-ref="bonusTime"></time>
    </div>
    <div class="bug-stats" data-ref="stats">${statRowsHtml('short')}</div>
  </div>
  <div class="pre">
    <div class="pre-row">
      <div class="pre-team"><span data-ref="preHome"></span><img class="pre-logo" alt="" hidden></div>
      <div class="pre-league"><img alt="" data-ref="preLeagueLogo" hidden><span data-ref="preVs">VS</span></div>
      <div class="pre-team pre-team--away"><img class="pre-logo" alt="" hidden><span data-ref="preAway"></span></div>
    </div>
    <div class="pre-info" data-ref="preInfo"></div>
  </div>
  <div class="l3" aria-live="polite">
    <div class="l3-photo" data-ref="photoBox" hidden><img alt="" data-ref="photo"></div>
    <div class="l3-strip"></div>
    <div class="l3-body">
      <div class="l3-head">
        <span class="l3-event-icon" data-ref="cardIcon" aria-hidden="true"></span>
        <span class="l3-tag" data-ref="tag"></span>
        <img class="l3-team-logo" alt="" data-ref="cardTeamLogo" hidden>
      </div>
      <div class="l3-name" data-ref="playerName"></div>
      <div class="l3-assist" data-ref="assist"></div>
    </div>
  </div>
  <div class="ht">
    <div class="ht-head"><span class="ht-tag">Перерыв</span><span data-ref="htTitle"></span></div>
    <div class="ht-teams">
      <div class="ht-team"><img class="ht-logo" alt="" hidden><span data-ref="htHome"></span></div>
      <div class="ht-score" data-ref="htScore"></div>
      <div class="ht-team"><span data-ref="htAway"></span><img class="ht-logo" alt="" hidden></div>
    </div>
    <div class="ht-stats">${statRowsHtml('full')}</div>
  </div>
`

const ref = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector<T>(`[data-ref="${name}"]`)!

const el = {
  bug: root.querySelector<HTMLElement>('.bug')!,
  homeLogo: root.querySelectorAll<HTMLImageElement>('.bug-logo')[0],
  awayLogo: root.querySelectorAll<HTMLImageElement>('.bug-logo')[1],
  homeName: ref('homeName'),
  awayName: ref('awayName'),
  score: root.querySelector<HTMLElement>('.bug-score')!,
  homeScore: ref('homeScore'),
  awayScore: ref('awayScore'),
  clock: root.querySelector<HTMLElement>('.bug-clock')!,
  period: ref('period'),
  time: ref('time'),
  bonus: ref('bonus'),
  bonusTeam: ref('bonusTeam'),
  bonusTime: ref('bonusTime'),
  stats: ref('stats'),
  preview: root.querySelector<HTMLElement>('.pre')!,
  preHomeLogo: root.querySelectorAll<HTMLImageElement>('.pre-logo')[0],
  preAwayLogo: root.querySelectorAll<HTMLImageElement>('.pre-logo')[1],
  preHome: ref('preHome'),
  preAway: ref('preAway'),
  preLeagueLogo: ref<HTMLImageElement>('preLeagueLogo'),
  preVs: ref('preVs'),
  preInfo: ref('preInfo'),
  halftime: root.querySelector<HTMLElement>('.ht')!,
  htTitle: ref('htTitle'),
  htHomeLogo: root.querySelectorAll<HTMLImageElement>('.ht-logo')[0],
  htAwayLogo: root.querySelectorAll<HTMLImageElement>('.ht-logo')[1],
  htHome: ref('htHome'),
  htAway: ref('htAway'),
  htScore: ref('htScore'),
  card: root.querySelector<HTMLElement>('.l3')!,
  photoBox: ref('photoBox'),
  photo: ref<HTMLImageElement>('photo'),
  tag: ref('tag'),
  cardIcon: ref('cardIcon'),
  cardTeamLogo: ref<HTMLImageElement>('cardTeamLogo'),
  playerName: ref('playerName'),
  assist: ref('assist'),
}

/** Пишем в DOM только изменившееся — иначе браузер пересчитывает раскладку зря. */
function setText(node: HTMLElement, value: string) {
  if (node.textContent !== value) node.textContent = value
}

function setLogo(img: HTMLImageElement, url: string | null) {
  const src = url ?? ''
  if (img.getAttribute('src') !== src) {
    if (src) img.src = src
    else img.removeAttribute('src')
  }
  img.hidden = !src
}

el.photo.addEventListener('error', () => {
  el.photo.removeAttribute('src')
  el.photoBox.hidden = true
})

el.cardTeamLogo.addEventListener('error', () => setLogo(el.cardTeamLogo, null))

// ---------- Табло ----------

let match: PublicMatch | null = null
let bonusBall: PublicMatchPage['bonusBall']
let shownScore: [number, number] | null = null

function renderBug(next: PublicMatch) {
  match = next

  setLogo(el.homeLogo, next.homeTeamLogoUrl)
  setLogo(el.awayLogo, next.awayTeamLogoUrl)
  setText(el.homeName, next.homeTeamName)
  setText(el.awayName, next.awayTeamName)
  setText(el.homeScore, String(next.homeScore))
  setText(el.awayScore, String(next.awayScore))
  setLogo(el.htHomeLogo, next.homeTeamLogoUrl)
  setLogo(el.htAwayLogo, next.awayTeamLogoUrl)
  setText(el.htHome, next.homeTeamName)
  setText(el.htAway, next.awayTeamName)
  setText(el.htScore, `${next.homeScore} : ${next.awayScore}`)

  // Счёт вырос — короткая вспышка блока счёта. Отмена гола (счёт уменьшился) — без вспышки.
  if (shownScore && next.homeScore + next.awayScore > shownScore[0] + shownScore[1]) {
    el.score.classList.remove('is-flash')
    void el.score.offsetWidth
    el.score.classList.add('is-flash')
  }
  shownScore = [next.homeScore, next.awayScore]

  renderClock()
}

// ---------- Превью до начала матча ----------

/**
 * Пока матч только запланирован, табло прячем, а снизу по центру висит плашка «команда — лига — команда».
 * Судья начал матч — превью уезжает, выезжает табло.
 */
function renderPreview(next: PublicMatch): boolean {
  const scheduled = next.status === 'Scheduled'

  setLogo(el.preHomeLogo, next.homeTeamLogoUrl)
  setLogo(el.preAwayLogo, next.awayTeamLogoUrl)
  setText(el.preHome, next.homeTeamName)
  setText(el.preAway, next.awayTeamName)
  setLogo(el.preLeagueLogo, next.leagueLogoUrl)
  el.preVs.hidden = !!next.leagueLogoUrl

  const info = [next.leagueName, competitionLabel(next.stageName, next.divisionName)]
  if (scheduled) info.push(`Начало ${formatTime(next.scheduledTimeUtc)}`)
  setText(el.preInfo, info.filter(Boolean).join('  ·  '))

  el.preview.classList.toggle('is-in', scheduled)
  return scheduled
}

function periodLabel(current: PublicMatch): string {
  const period = Math.max(1, current.currentPeriod)
  return `${period}Т`
}

/** Часы матча в секундах: время непрерывно, второй тайм 25-минутных периодов идёт с 25:00. */
function matchSeconds(current: PublicMatch): number {
  const elapsed = periodElapsedSeconds(current) ?? 0
  const offset = (Math.max(1, current.currentPeriod) - 1) * (current.periodDurationMinutes ?? 0) * 60
  return offset + elapsed
}

function formatSeconds(total: number) {
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

function renderBonus(current: PublicMatch) {
  const nowMs = current.pausedAtUtc ? Date.parse(current.pausedAtUtc) : Date.now()
  const seconds = bonusBall ? Math.ceil((Date.parse(bonusBall.expiresAtUtc) - nowMs) / 1000) : 0
  if (!bonusBall || !(seconds > 0) || (current.status !== 'InProgress' && current.status !== 'Pause')) {
    el.bonus.hidden = true
    return
  }

  setText(el.bonusTeam, bonusBall.teamId === current.homeTeamId ? current.homeTeamName : current.awayTeamName)
  setText(el.bonusTime, formatSeconds(seconds))
  el.bonus.hidden = false
}

/** Часы как в ТВ-табло. */
function renderClock() {
  if (!match) return

  let period = ''
  let time = ''
  let stopped = false

  if (match.status === 'Scheduled') {
    period = 'Начало'
    time = formatTime(match.scheduledTimeUtc)
  } else if (match.status === 'Finished') {
    time = 'Финал'
  } else if (match.status === 'Cancelled') {
    time = 'Отменён'
  } else if (isLiveMatch(match.status)) {
    const total = matchSeconds(match)

    period = periodLabel(match)
    time = formatSeconds(total)
    stopped = match.status === 'Pause' || match.status === 'Halftime'
  }

  renderBonus(match)
  setText(el.period, period)
  setText(el.time, time)
  el.clock.classList.toggle('is-stopped', stopped)
}

// Тикаем чаще секунды, чтобы смена цифры не отставала; DOM трогаем только при смене строки.
setInterval(() => {
  renderClock()
  renderStatsSchedule()
}, 250)

// ---------- Статистика ----------

let statistics: PublicMatchStatistics | null = null
let statsHideTimer: number | undefined
/** 5-минутка часов матча на прошлом тике: плашка выезжает при переходе на следующую. */
let lastMark: number | null = null

// Строки и плашки под табло, и окна перерыва.
const statRows = Array.from(root.querySelectorAll<HTMLElement>('.st-row'), (row) => {
  const [homeValue, awayValue] = row.querySelectorAll<HTMLElement>('.st-values b')
  const [homeBar, awayBar] = row.querySelectorAll<HTMLElement>('.st-bars i')
  return { key: row.dataset.stat as keyof PublicTeamStats, homeValue, awayValue, homeBar, awayBar }
})

/** Значения обновляются и пока статистика на экране — счёт ударов может смениться при показе. */
function renderStats(next: PublicMatchStatistics | null | undefined) {
  statistics = next ?? null
  if (!statistics) {
    hideStats()
    el.halftime.classList.remove('is-in')
    return
  }

  for (const row of statRows) {
    const home = statistics.home[row.key]
    const away = statistics.away[row.key]
    const total = home + away
    const format = (value: number) => (row.key === 'expectedGoals' ? value.toFixed(2) : String(value))
    const share = (value: number) => `${total === 0 ? 0 : (value / total) * 100}%`

    setText(row.homeValue, format(home))
    setText(row.awayValue, format(away))
    row.homeValue.classList.toggle('is-lead', total > 0 && home >= away)
    row.awayValue.classList.toggle('is-lead', total > 0 && away >= home)
    row.homeBar.classList.toggle('is-lead', total > 0 && home >= away)
    row.awayBar.classList.toggle('is-lead', total > 0 && away >= home)
    row.homeBar.style.setProperty('--share', share(home))
    row.awayBar.style.setProperty('--share', share(away))
  }
}

/**
 * В перерыве после первого тайма итог матча и есть статистика тайма.
 * Сервер отдаёт только итог, поэтому после следующих таймов честно пишем «матча».
 */
function halftimeTitle(period: number): string {
  if (period !== 1) return 'Статистика матча'
  return 'Статистика 1-го тайма'
}

function renderStatsSchedule() {
  if (!match) return

  const period = statistics && match.status === 'Halftime' ? match.currentPeriod : null
  if (period !== null) {
    hideStats()
    setText(el.htTitle, halftimeTitle(period))
  }
  el.halftime.classList.toggle('is-in', period !== null)

  if (!isLiveMatch(match.status)) {
    lastMark = null
    return
  }

  // Оверлей открыли посреди матча — ждём следующую 5-минутку, а не показываем сразу.
  const mark = Math.floor(matchSeconds(match) / STATS_EVERY_SECONDS)
  if (lastMark !== null && mark > lastMark && match.status === 'InProgress') showStats()
  lastMark = mark
}

function showStats() {
  if (!statistics) return
  window.clearTimeout(statsHideTimer)
  el.stats.classList.add('is-in')
  statsHideTimer = window.setTimeout(hideStats, STATS_VISIBLE_MS)
}

function hideStats() {
  window.clearTimeout(statsHideTimer)
  el.stats.classList.remove('is-in')
}

// ---------- Плашки событий ----------

const seenEvents = new Set<string>()
let initialized = false
const queue: Card[] = []
/** Плашка, которая сейчас готовится или на экране. */
let current: Card | null = null
let hideTimer: number | undefined

function buildCard(event: PublicEvent, match: PublicMatch): Card | null {
  const kind = CARD_KINDS[event.type]
  if (!kind || !event.playerName || event.isVoided) return null

  const isHome = event.teamId ? event.teamId === match.homeTeamId : event.teamName === match.homeTeamName
  const isAway = event.teamId ? event.teamId === match.awayTeamId : event.teamName === match.awayTeamName
  const teamLogoUrl = isHome ? match.homeTeamLogoUrl : isAway ? match.awayTeamLogoUrl : null

  return {
    id: event.id,
    kind,
    tag: cardTag(kind, event),
    icon: cardIcon(kind, event),
    teamLogoUrl,
    playerName: event.playerName,
    assistName: kind === 'goal' || kind === 'own-goal' ? event.relatedPlayerName?.trim() || null : null,
    photoUrl: event.playerPhotoUrl ?? null,
  }
}

function handleEvents(page: PublicMatchPage) {
  // При открытии оверлея старые события не всплывают — только то, что случится дальше.
  if (!initialized) {
    for (const event of page.events) seenEvents.add(event.id)
    initialized = true
    return
  }

  const fresh: Card[] = []
  for (const event of page.events) {
    if (seenEvents.has(event.id)) continue
    seenEvents.add(event.id)
    const card = buildCard(event, page.match)
    if (card) fresh.push(card)
  }

  for (const event of page.events) {
    if (event.isVoided) dropCard(event.id)
  }

  if (fresh.length === 0) return
  queue.push(...fresh)
  if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE)
  if (!current) void showNext()
}

/** Ждём фото заранее, чтобы плашка не выезжала с пустым квадратом; но не дольше 1,5 с. */
function preload(url: string | null): Promise<void> {
  if (!url) return Promise.resolve()
  const image = new Image()
  image.src = url
  return Promise.race([
    image.decode().catch(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, 1500)),
  ])
}

async function showNext() {
  const card = queue.shift()
  current = card ?? null
  if (!card) return

  await preload(card.photoUrl)
  // Пока грузилось фото, событие могли отменить.
  if (current !== card) return

  setLogo(el.photo, card.photoUrl)
  el.photoBox.hidden = el.photo.hidden
  el.cardIcon.innerHTML = card.icon
  setText(el.tag, card.tag)
  setLogo(el.cardTeamLogo, card.teamLogoUrl)
  setText(el.playerName, card.playerName)
  setText(el.assist, card.assistName ? `Ассист: ${card.assistName}` : '')

  el.card.className = `l3 l3--${card.kind}`
  void el.card.offsetWidth
  el.card.classList.add('is-in')
  hideTimer = window.setTimeout(() => hideCard(card), CARD_VISIBLE_MS)
}

function hideCard(card: Card) {
  if (current !== card) return
  window.clearTimeout(hideTimer)
  el.card.classList.replace('is-in', 'is-out')

  window.setTimeout(() => {
    el.card.classList.remove('is-out')
    current = null
    window.setTimeout(() => {
      if (!current) void showNext()
    }, CARD_GAP_MS)
  }, CARD_OUT_MS)
}

/** Судья отменил событие: убираем из очереди, а с экрана — досрочно. */
function dropCard(id: string) {
  const index = queue.findIndex((card) => card.id === id)
  if (index >= 0) queue.splice(index, 1)

  if (current?.id !== id) return
  if (el.card.classList.contains('is-in')) {
    hideCard(current)
  } else {
    current = null
    void showNext()
  }
}

// ---------- Данные ----------

/**
 * Матч задаётся коротким номером (?match=125 — так удобно вбивать вручную) или Id (старые ссылки).
 * Подписка SignalR идёт по Id: в режиме номера он известен после первой загрузки.
 */
function createApiSource(matchParam: string): MatchSource {
  const number = /^\d+$/.test(matchParam) ? Number(matchParam) : null
  let resolveId: ((id: string) => void) | null = null
  const matchId =
    number === null ? Promise.resolve(matchParam) : new Promise<string>((resolve) => (resolveId = resolve))

  return {
    load: async () => {
      const page = number === null ? await publicApi.overlay(matchParam) : await publicApi.matchByNumber(number)
      resolveId?.(page.match.id)
      return page
    },
    subscribe(onChange) {
      const connection = new HubConnectionBuilder()
        .withUrl('/hubs/matches')
        // Переподключаемся бесконечно: оверлей может висеть в эфире часами.
        .withAutomaticReconnect({
          nextRetryDelayInMilliseconds: () => RETRY_MS,
        })
        .configureLogging(LogLevel.Warning)
        .build()
      const join = async () => {
        try {
          await connection.invoke('SubscribeMatch', await matchId)
          onChange()
        } catch {
          // Подписка не прошла — выручит опрос.
        }
      }
      const start = async () => {
        try {
          await connection.start()
          await join()
        } catch {
          setTimeout(() => void start(), RETRY_MS)
        }
      }
      connection.on('MatchUpdated', onChange)
      connection.onreconnected(() => void join())
      void start()
    },
  }
}

function startOverlay(source: MatchSource) {
  let loading = false
  let pending = false
  let pollTimer: number | undefined

  const schedulePoll = (ms: number) => {
    window.clearTimeout(pollTimer)
    pollTimer = window.setTimeout(() => void refresh(), ms)
  }

  const refresh = async () => {
    // Несколько пушей подряд схлопываются в один запрос.
    if (loading) {
      pending = true
      return
    }
    loading = true

    try {
      const page = await source.load()
      root.style.display = ''
      bonusBall = page.bonusBall
      renderBug(page.match)
      renderStats(page.statistics)
      handleEvents(page)
      const preview = renderPreview(page.match)
      el.bug.classList.toggle('is-visible', !preview)
      schedulePoll(isLiveMatch(page.match.status) ? POLL_LIVE_MS : POLL_IDLE_MS)
    } catch (error) {
      // При отзыве доступа убираем устаревшее табло из эфира, без сообщений поверх видео.
      if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
        root.style.display = 'none'
        schedulePoll(POLL_IDLE_MS)
      } else {
        schedulePoll(RETRY_MS)
      }
    } finally {
      loading = false
      if (pending) {
        pending = false
        void refresh()
      }
    }
  }

  // Шрифт грузится до первого показа, чтобы табло не «прыгало» при подмене шрифта.
  void document.fonts.ready.then(() => void refresh())
  source.subscribe(() => void refresh())
}

const params = new URLSearchParams(location.search)
const matchParam = params.get('match')?.trim()
// ?bonusStyle=compact (слева), label (слева с подписью) или pill (по центру).
const bonusStyle = params.get('bonusStyle')
el.bonus.dataset.layout = bonusStyle === 'label' || bonusStyle === 'pill' ? bonusStyle : 'compact'

const theme = params.get('theme')
if (theme !== 'classic') {
  document.documentElement.dataset.theme = theme === 'electric' || theme === 'ivory' ? theme : 'emerald'
}

if (params.has('demo')) {
  void import('./demo').then(({ createDemoSource }) =>
    startOverlay(createDemoSource(params.has('bg'), params.has('break'), params.has('pre'))),
  )
} else if (matchParam) {
  startOverlay(createApiSource(matchParam))
} else {
  root.textContent = 'Укажите матч: /overlay.html?match=<номер матча>'
  root.style.cssText = 'color:#fff;font:600 2rem sans-serif;padding:2rem;background:#0a1322cc;inset:auto;'
}
