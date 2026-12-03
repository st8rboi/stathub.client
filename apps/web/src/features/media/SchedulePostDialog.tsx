import { useMutation } from '@tanstack/react-query'
import { type SubmitEvent } from 'react'
import { ErrorText } from '@/shared/ui/ErrorText'
import { initials } from '@/shared/lib/initials'
import { LogoBadge } from '@/shared/ui/layout'
import { Modal } from '@/shared/ui/Modal'
import { getSchedulePost, type SchedulePostQuery, type ScheduleTeam } from './api'
import scheduleArtwork from './schedule-artwork.png'
import './schedule-fonts.css'

interface Props {
  tournamentId: string
  onClose: () => void
}

type DivisionSchedule = Awaited<ReturnType<typeof getSchedulePost>>['divisions'][number]

export function SchedulePostDialog({ tournamentId, onClose }: Props) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const schedule = useMutation({ mutationFn: (query: SchedulePostQuery) => getSchedulePost(tournamentId, query) })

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
    <Modal open onClose={onClose} title="Расписание для поста">
      <form onSubmit={submit}>
        <label>
          Первый день
          <input name="from" type="date" required />
        </label>
        <label>
          Последний день
          <input name="through" type="date" required />
        </label>
        <label>
          Номер тура
          <input name="roundNumber" type="number" min="1" step="1" />
        </label>
        <p className="hint">Часовой пояс: {timeZone}</p>
        <ErrorText error={schedule.error} />
        <div className="actions">
          <button type="submit" disabled={schedule.isPending}>
            {schedule.isPending ? 'Загружаем…' : 'Показать расписание'}
          </button>
        </div>
      </form>

      {schedule.data?.divisions.length === 0 && <p className="muted">За выбранные даты матчей нет.</p>}
      {schedule.data && schedule.variables && (
        <div key={schedule.submittedAt}>
          {schedule.data.divisions.map((division) => (
            <DivisionPost key={division.divisionId} division={division} query={schedule.variables} />
          ))}
        </div>
      )}
    </Modal>
  )
}

function DivisionPost({ division, query }: { division: DivisionSchedule; query: SchedulePostQuery }) {
  const download = useMutation({ mutationFn: () => downloadSchedulePost(division, query) })
  const dateTime = new Intl.DateTimeFormat('ru-RU', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: query.timeZone,
  })

  return (
    <section>
      <div className="toolbar">
        <h3>{division.name}</h3>
        <button type="button" className="secondary" disabled={download.isPending} onClick={() => download.mutate()}>
          {download.isPending ? 'Готовим PNG…' : 'Скачать PNG'}
        </button>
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
          </tr>
        </thead>
        <tbody>
          {division.matches.map((match) => (
            <tr key={match.matchId}>
              <td><time dateTime={match.startsAt}>{dateTime.format(new Date(match.startsAt))}</time></td>
              <td><Team team={match.home} /></td>
              <td><Team team={match.away} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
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

async function downloadSchedulePost(division: DivisionSchedule, query: SchedulePostQuery) {
  const artwork = await loadImage(scheduleArtwork).catch(() => {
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

  const heading = query.roundNumber ? `${division.name} · Тур ${query.roundNumber}` : division.name
  const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' })
  const start = new Date(query.from)
  const dateRange = query.from === query.through ? date.format(start) : date.formatRange(start, new Date(query.through))
  const names = [heading, dateRange, ...teams.map((team) => team.name)].join(' ').toLocaleUpperCase('ru-RU')
  await Promise.all([
    document.fonts.load('900 26px "Schedule Montserrat"', names),
    document.fonts.load('17px "Schedule Unbounded"', '0123456789. |:'),
  ]).catch(() => {
    throw new Error('Не удалось загрузить шрифты расписания.')
  })

  context.textBaseline = 'middle'
  context.fillStyle = '#fff'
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

  const png = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Браузер не смог сохранить расписание как PNG.'))
    }, 'image/png')
  })
  const url = URL.createObjectURL(png)
  const link = document.createElement('a')
  link.href = url
  const fileName = division.name.replace(/[<>:"/\\|?*]/g, '-').trim()
  link.download = `Расписание - ${fileName} - ${query.from}.png`
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 30000)

  return [...new Set(teams.filter((team) => team.logoUrl && !logos.get(team.logoUrl)).map((team) => team.name))]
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
) {
  const size = 74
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
  context.font = 'bold 22px Arial, sans-serif'
  context.textAlign = 'center'
  context.fillText(initials(team.name), x + size / 2, y + size / 2, size - 12)
  context.restore()
}
