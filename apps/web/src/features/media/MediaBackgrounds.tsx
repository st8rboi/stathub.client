import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import type { League } from '@/features/leagues/types'
import { useLeague } from '@/features/leagues/hooks'
import { useTournamentOutlet } from '@/features/tournaments/tournamentOutlet'
import { ErrorText } from '@/shared/ui/ErrorText'
import { publicSiteOrigin } from '@/shared/lib/publicSite'
import { useConfirm } from '@/shared/ui/confirmContext'
import { changeBackground, type BackgroundKind, type MediaBackgroundsDto } from './api'
import scheduleArtwork from './schedule-artwork.png'
import './media-backgrounds.css'

export function MediaBackgrounds({ data }: { data: MediaBackgroundsDto }) {
  const { tournament } = useTournamentOutlet()
  const league = useLeague(tournament.leagueId)
  return (
    <div className="media-backgrounds">
      <BackgroundEditor kind="schedule" url={data.scheduleUrl} />
      <BackgroundEditor kind="header" url={data.headerUrl} league={league.data} />
    </div>
  )
}

function BackgroundEditor({ kind, url, league }: { kind: BackgroundKind; url: string | null; league?: League }) {
  const { tournament } = useTournamentOutlet()
  const client = useQueryClient()
  const confirm = useConfirm()
  const header = kind === 'header'
  const title = header ? 'Шапка лиги' : 'Фон поста'
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string>()
  const [error, setError] = useState('')
  const mutation = useMutation({
    mutationFn: (selected: File | null) => changeBackground(tournament.id, kind, selected),
    onSuccess: async (value) => {
      const prefix = ['media-backgrounds', tournament.leagueId]
      const queryKey = header ? prefix : [...prefix, tournament.id]
      await client.cancelQueries({ queryKey })
      client.setQueriesData<MediaBackgroundsDto>({ queryKey }, (old) =>
        old && { ...old, [header ? 'headerUrl' : 'scheduleUrl']: value })
      setFile(null)
    },
  })

  useEffect(() => {
    if (!file) return
    const src = URL.createObjectURL(file)
    const image = new Image()
    image.onload = () => setPreview(src)
    image.onerror = () => {
      setError('Не удалось открыть изображение. Выберите другой файл.')
      setFile(null)
    }
    image.src = src
    return () => {
      image.onload = image.onerror = null
      URL.revokeObjectURL(src)
    }
  }, [file])

  function select(next: File | null) {
    mutation.reset()
    setPreview(undefined)
    setFile(null)
    setError('')
    if (!next) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(next.type) || !next.size || next.size > 8 * 1024 * 1024) {
      setError('Выберите PNG, JPEG или WebP до 8 МБ.')
      return
    }
    setFile(next)
  }

  async function remove() {
    if (await confirm({
      title: 'Вернуть стандартное оформление?',
      message: header ? 'Загруженная шапка исчезнет с публичной страницы лиги.' : 'Новые посты будут создаваться со стандартным фоном.',
      confirmLabel: 'Вернуть',
    })) {
      setError('')
      mutation.mutate(null)
    }
  }

  const src = (file && preview) || url
  const busy = mutation.isPending
  return (
    <section className="media-background" aria-label={title}>
      <div className={'media-sample media-sample--' + kind}>
        {src ? <img src={src} alt="" /> : !header && <img src={scheduleArtwork} alt="" />}
        {header ? <strong>{league?.name ?? 'Шапка лиги'}</strong> : src && <strong>Расписание</strong>}
      </div>
      <div className="media-background-body">
        <div className="media-background-heading">
          <h3>{title}</h3>
          {league?.status === 'Published' && (
            <a href={publicSiteOrigin() + '/leagues/' + encodeURIComponent(league.slug)} target="_blank" rel="noopener noreferrer">
              Открыть лигу ↗
            </a>
          )}
        </div>
        <p className="hint">{header
          ? 'Публичная страница всей лиги. Рекомендуем 1920 × 400 пикселей.'
          : 'Расписание этого турнира. Рекомендуем 1080 × 1080 пикселей.'}</p>
        <div className="actions">
          {file ? (
            <>
              <button type="button" disabled={busy || !preview} onClick={() => mutation.mutate(file)}>
                {busy ? 'Сохраняем…' : header ? 'Опубликовать' : 'Сохранить'}
              </button>
              <button type="button" className="ghost" disabled={busy} onClick={() => select(null)}>Отмена</button>
            </>
          ) : (
            <>
              <label className="file-button" aria-disabled={busy}>
                {url ? 'Заменить' : 'Загрузить'}
                <input type="file" className="visually-hidden" accept="image/png,image/jpeg,image/webp"
                  aria-label={title} disabled={busy} onChange={(event) => {
                    select(event.target.files?.[0] ?? null)
                    event.target.value = ''
                  }} />
              </label>
              {url && <button type="button" className="ghost" disabled={busy} onClick={() => void remove()}>
                {busy ? 'Удаляем…' : 'Убрать'}
              </button>}
            </>
          )}
        </div>
        {mutation.isSuccess && <span role="status" className="hint">{url ? 'Сохранено' : 'Стандартный фон восстановлен'}</span>}
        <ErrorText error={error || mutation.error} />
      </div>
    </section>
  )
}
