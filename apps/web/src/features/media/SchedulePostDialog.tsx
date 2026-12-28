import { useMutation } from '@tanstack/react-query'
import { type SubmitEvent } from 'react'
import { ErrorText } from '@/shared/ui/ErrorText'
import { initials } from '@/shared/lib/initials'
import { LogoBadge } from '@/shared/ui/layout'
import { Modal } from '@/shared/ui/Modal'
import { getSchedulePost, type SchedulePostQuery, type ScheduleTeam } from './api'
import scheduleArtwork from './schedule-artwork.png'
import { broadcastTemplate, type BroadcastTemplate } from './broadcastTemplates'
import './schedule-fonts.css'

interface Props {
  tournamentId: string
  scheduleUrl?: string | null
  broadcastMode?: boolean
  onClose: () => void
}

type DivisionSchedule = Awaited<ReturnType<typeof getSchedulePost>>['divisions'][number]

type ScheduleMatch = DivisionSchedule['matches'][number]

export function SchedulePostDialog({ tournamentId, scheduleUrl, broadcastMode, onClose }: Props) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const schedule = useMutation({ mutationFn: (query: SchedulePostQuery) => getSchedulePost(tournamentId, query) })

  const { tournamentName = '', divisions: allDivisions } = schedule.data ?? {}
  const divisions = allDivisions?.filter(({ name }) => !broadcastMode || broadcastTemplate(name))

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    schedule.mutate({
      from: String(fields.get('from') ?? ''),
      through: String(fields.get('through') ?? ''),
      roundNumber: String(fields.get('roundNumber') ?? ''),
      timeZone,
    })
  }

  return (
    <Modal open onClose={onClose} title={broadcastMode ? 'Превью трансляций' : 'Расписание для поста'}>
      <form onSubmit={submit}>
        <label>
          Первый день
          <input name="from" type="date" required />
        </label>
        <label>
          Последний день
          <input name="through" type="date" required />
        </label>
        {!broadcastMode && (
          <label>
            Номер тура
            <input name="roundNumber" type="number" min="1" step="1" />
          </label>
        )}
        <p className="hint">Часовой пояс: {timeZone}</p>
        <ErrorText error={schedule.error} />
        <div className="actions">
          <button type="submit" disabled={schedule.isPending}>
            {schedule.isPending ? 'Загружаем…' : 'Показать расписание'}
          </button>
        </div>
      </form>

      {divisions?.length === 0 && (
        <p className="muted">
          {broadcastMode ? 'За выбранные даты матчей в трёх дивизионах нет.' : 'За выбранные даты матчей нет.'}
        </p>
      )}
      {divisions && schedule.variables && (
        <div key={schedule.submittedAt}>
          {divisions.map((division) => (
            <DivisionPost
              key={division.divisionId}
              division={division}
              scheduleUrl={scheduleUrl}
              tournamentName={tournamentName}
              query={schedule.variables}
              broadcast={broadcastMode ? broadcastTemplate(division.name) : undefined}
            />
          ))}
        </div>
      )}
    </Modal>
  )
}

function DivisionPost({ division, query, broadcast, scheduleUrl, tournamentName }: {
  scheduleUrl?: string | null
  tournamentName: string
  division: DivisionSchedule
  query: SchedulePostQuery
  broadcast?: BroadcastTemplate
}) {
  const download = useMutation({ mutationFn: () => downloadSchedulePost(division, query, tournamentName, scheduleUrl) })
  const dateTime = new Intl.DateTimeFormat('ru-RU', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: query.timeZone,
  })

  return (
    <section>
      <div className="toolbar">
        <h3>{division.name}</h3>
        {!broadcast && (
          <button type="button" className="secondary" disabled={download.isPending} onClick={() => download.mutate()}>
            {download.isPending ? 'Готовим PNG…' : 'Скачать PNG'}
          </button>
        )}
      </div>
      <ErrorText error={download.error} />
      {download.data && download.data.length > 0 && (
        <p className="hint">Не удалось загрузить логотипы: {download.data.join(', ')}. В PNG использованы инициалы.</p>
      )}
      <table>
        <thead>
          <tr>
            <th scope="col">Дата и время</th>
            <th scope="col">Хозяева</th>
            <th scope="col">Гости</th>
            {broadcast && <th scope="col">Превью трансляции</th>}
          </tr>
        </thead>
        <tbody>
          {division.matches.map((match) => (
            <tr key={match.matchId}>
              <td><time dateTime={match.startsAt}>{dateTime.format(new Date(match.startsAt))}</time></td>
              <td><Team team={match.home} /></td>
              <td><Team team={match.away} /></td>
              {broadcast && <td><BroadcastDownload template={broadcast} match={match} timeZone={query.timeZone} /></td>}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function BroadcastDownload({ match, timeZone, template }: { match: ScheduleMatch; timeZone: string; template: BroadcastTemplate }) {
  const download = useMutation({ mutationFn: () => downloadBroadcastPreview(match, timeZone, template) })
  return (
    <>
      <button type="button" className="secondary" disabled={download.isPending} onClick={() => download.mutate()}>
        {download.isPending ? 'Готовим PNG…' : 'Скачать PNG'}
      </button>
      <ErrorText error={download.error} />
    </>
  )
}

function Team({ team }: { team: ScheduleTeam }) {
  return (
    <>
      <LogoBadge src={team.logoUrl} name={team.name} size="sm" /> {team.name}
    </>
  )
}

const artworkSize = 1080
const headerHeight = 244
const footerStart = 968
const matchHeight = 134

async function downloadSchedulePost(
  division: DivisionSchedule, query: SchedulePostQuery, tournamentName: string, scheduleUrl?: string | null,
) {
  const artwork = await loadImage(scheduleUrl ?? scheduleArtwork).catch(() => {
    throw new Error('Не удалось загрузить оформление расписания.')
  })

  const teams = division.matches.flatMap(({ home, away }) => [home, away])
  const logoUrls = [...new Set(teams.map((team) => team.logoUrl).filter((url) => url !== null))]
  const logos = new Map(await Promise.all(
    logoUrls.map(async (url) => [url, await loadImage(url).catch(() => null)] as const),
  ))

  const matchArea = Math.max(footerStart - headerHeight, matchHeight * division.matches.length + 54)
  const height = headerHeight + matchArea + artworkSize - footerStart
  const canvas = document.createElement('canvas')
  canvas.width = artworkSize
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Браузер не смог создать изображение расписания.')

  if (scheduleUrl) {
    // Собственный фон заполняет пост без искажений, даже когда матчей много.
    const scale = Math.max(artworkSize / artwork.naturalWidth, height / artwork.naturalHeight)
    const w = artwork.naturalWidth * scale
    const h = artwork.naturalHeight * scale
    context.fillStyle = '#0c182b'
    context.fillRect(0, 0, artworkSize, height)
    context.drawImage(artwork, (artworkSize - w) / 2, (height - h) / 2, w, h)
    context.fillStyle = 'rgba(5, 15, 33, .54)'
    context.fillRect(0, 0, artworkSize, height)
  } else {
    // Шапка и партнёрские логотипы сохраняют пропорции. Под строки растягивается средняя часть фона.
    const artworkScale = artwork.naturalHeight / artworkSize
    const bands = [
      [0, headerHeight, 0, headerHeight],
      [headerHeight, footerStart, headerHeight, matchArea],
      [footerStart, artworkSize, headerHeight + matchArea, artworkSize - footerStart],
    ]
    for (const [from, to, y, bandHeight] of bands) {
      context.drawImage(
        artwork, 0, from * artworkScale, artwork.naturalWidth, (to - from) * artworkScale,
        0, y, artworkSize, bandHeight,
      )
    }
  }

  const heading = query.roundNumber ? `${division.name} · Тур ${query.roundNumber}` : division.name
  const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' })
  const start = new Date(query.from)
  const dateRange = query.from === query.through ? date.format(start) : date.formatRange(start, new Date(query.through))
  const names = [heading, dateRange, tournamentName, 'Расписание', ...teams.map((team) => team.name)].join(' ').toLocaleUpperCase('ru-RU')
  await Promise.all([
    document.fonts.load('900 26px "Schedule Montserrat"', names),
    document.fonts.load('17px "Schedule Unbounded"', '0123456789. |:'),
  ]).catch(() => {
    throw new Error('Не удалось загрузить шрифты расписания.')
  })

  context.textBaseline = 'middle'
  context.fillStyle = '#fff'
  if (scheduleUrl) {
    context.textAlign = 'center'
    context.font = '900 30px "Schedule Montserrat", sans-serif'
    context.fillText(tournamentName.toLocaleUpperCase('ru-RU'), artworkSize / 2, 68, 840)
    context.font = '900 66px "Schedule Montserrat", sans-serif'
    context.fillText('РАСПИСАНИЕ', artworkSize / 2, 136)
    context.textAlign = 'left'
  }
  context.font = '900 26px "Schedule Montserrat", sans-serif'
  context.fillText(heading.toLocaleUpperCase('ru-RU'), 157, 219, 385)
  context.textAlign = 'right'
  context.fillText(dateRange.toLocaleUpperCase('ru-RU'), 924, 219, 350)
  context.textAlign = 'left'

  const matchDate = new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    timeZone: query.timeZone,
  })
  const matchTime = new Intl.DateTimeFormat('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: query.timeZone,
  })
  const firstMatchY = headerHeight + (matchArea - matchHeight * division.matches.length) / 2 + matchHeight / 2

  division.matches.forEach((match, index) => {
    const center = firstMatchY + index * matchHeight
    const compositionCenterX = artworkSize / 2
    context.save()
    context.translate(compositionCenterX, center)
    context.scale(1.10, 1.10)
    context.translate(-compositionCenterX, 0)
    drawTeamLogo(context, match.home, logos.get(match.home.logoUrl ?? ''), 339, -37)
    drawTeamLogo(context, match.away, logos.get(match.away.logoUrl ?? ''), 450, -37)

    context.fillStyle = '#fff'
    context.fillRect(432, -35, 1, 70)
    context.font = '900 23px "Schedule Montserrat", sans-serif'
    context.fillText(match.home.name.toLocaleUpperCase('ru-RU'), 548, -27, 350)
    context.fillText(match.away.name.toLocaleUpperCase('ru-RU'), 548, 2, 350)
    context.fillStyle = '#eee6f4'
    context.font = '17px "Schedule Unbounded", sans-serif'
    const startsAt = new Date(match.startsAt)
    context.fillText(`${matchDate.format(startsAt)} | ${matchTime.format(startsAt)}`, 548, 32, 350)
    context.restore()
  })

  await downloadPng(canvas, 'Расписание - ' + division.name + ' - ' + query.from)
  return [...new Set(teams.filter((team) => team.logoUrl && !logos.get(team.logoUrl)).map((team) => team.name))]
}

async function downloadBroadcastPreview(match: ScheduleMatch, timeZone: string, template: BroadcastTemplate) {
  const startsAt = new Date(match.startsAt)
  const matchDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone })
  const matchTime = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone })
  const homeName = match.home.name.toLocaleUpperCase('ru-RU')
  const awayName = match.away.name.toLocaleUpperCase('ru-RU')
  const date = matchDate.format(startsAt).toLocaleUpperCase('ru-RU')
  const time = matchTime.format(startsAt)
  const venue = template.venue
  const [artwork, homeLogo, awayLogo] = await Promise.all([
    loadImage(template.artwork).catch(() => {
      throw new Error('Не удалось загрузить оформление превью трансляции.')
    }),
    match.home.logoUrl ? loadImage(match.home.logoUrl).catch(() => null) : null,
    match.away.logoUrl ? loadImage(match.away.logoUrl).catch(() => null) : null,
    Promise.all([
      document.fonts.load('700 66px "Broadcast Roboto Condensed"', homeName + ' ' + awayName),
      document.fonts.load('800 58px "Broadcast Golos Text"', [date, time, venue].join(' ')),
    ]).catch(() => {
      throw new Error('Не удалось загрузить шрифты превью трансляции.')
    }),
  ])

  const canvas = document.createElement('canvas')
  canvas.width = 1280
  canvas.height = 720
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Браузер не смог создать превью трансляции.')
  context.imageSmoothingQuality = 'high'
  context.drawImage(artwork, 0, 0, canvas.width, canvas.height)
  context.textBaseline = 'middle'
  drawTeamLogo(context, match.home, homeLogo, 120, 132, 179)
  drawTeamLogo(context, match.away, awayLogo, 120, 382, 179)

  context.fillStyle = '#fffefa'
  context.font = '700 66px "Broadcast Roboto Condensed", sans-serif'
  context.fillText(homeName, 350, 225, 430)
  context.fillText(awayName, 350, 475, 430)

  const detailsCenterX = 1016
  context.textAlign = 'center'
  context.fillStyle = template.dateColor
  context.font = '800 58px "Broadcast Golos Text", sans-serif'
  context.fillText(date, detailsCenterX, 277, 350)
  context.fillStyle = '#fffefa'
  context.font = '800 104px "Broadcast Golos Text", sans-serif'
  context.fillText(time, detailsCenterX, 372, 320)

  context.save()
  context.font = '800 27px "Broadcast Golos Text", sans-serif'
  const pinWidth = 26
  const gap = 12
  const venueWidth = Math.min(context.measureText(venue).width, 275)
  const rowWidth = pinWidth + gap + venueWidth
  context.translate(detailsCenterX - rowWidth / 2, 457)
  context.fillStyle = template.venueColor
  const venuePin = new Path2D('M13 -20A13 13 0 0 0 0 -7C0 2 13 19 13 19S26 2 26 -7A13 13 0 0 0 13 -20Z')
  venuePin.moveTo(18, -7)
  venuePin.arc(13, -7, 5, 0, Math.PI * 2)
  context.fill(venuePin, 'evenodd')
  context.textAlign = 'left'
  context.fillText(venue, pinWidth + gap, 0, 275)
  context.restore()

  const fileDate = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone }).format(startsAt)
  await downloadPng(canvas, ['Трансляция', match.home.name, match.away.name, fileDate, time.replace(':', '-')].join(' - '))
}

async function downloadPng(canvas: HTMLCanvasElement, fileName: string) {
  const png = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Браузер не смог сохранить изображение в PNG.'))
    }, 'image/png')
  })
  const url = URL.createObjectURL(png)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName.replace(/[<>:"/\\|?*]/g, '-').trim() + '.png'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    if (new URL(url, window.location.href).origin !== window.location.origin) image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = reject
    image.src = url
  })
}

function drawTeamLogo(
  context: CanvasRenderingContext2D,
  team: ScheduleTeam,
  logo: HTMLImageElement | null | undefined,
  x: number,
  y: number,
  size = 74,
) {
  if (logo) {
    const scale = size / Math.max(logo.naturalWidth, logo.naturalHeight)
    const width = logo.naturalWidth * scale
    const height = logo.naturalHeight * scale
    context.drawImage(logo, x + (size - width) / 2, y + (size - height) / 2, width, height)
    return
  }

  context.save()
  context.fillStyle = '#4e2660'
  context.beginPath()
  context.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = '#fff'
  context.font = 'bold ' + Math.round(size * 22 / 74) + 'px Arial, sans-serif'
  context.textAlign = 'center'
  context.fillText(initials(team.name), x + size / 2, y + size / 2, size - 12)
  context.restore()
}
