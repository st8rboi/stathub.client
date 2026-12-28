import { useEffect, useState, type SubmitEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTournamentOutlet } from '@/features/tournaments/tournamentOutlet'
import { copyText, overlayUrl } from '@/shared/lib/publicSite'
import { useConfirm } from '@/shared/ui/confirmContext'
import { ErrorText } from '@/shared/ui/ErrorText'
import { Icon } from '@/shared/ui/Icon'
import { Badge, Card, EmptyState, Loading, LogoBadge } from '@/shared/ui/layout'
import { Modal } from '@/shared/ui/Modal'
import { deleteBroadcastKey, getBroadcastKey, getBroadcasts, saveBroadcastKey, type BroadcastMatch } from './api'
import './broadcasts.css'

const dateLabel = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })
const timeLabel = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' })

function localDate(date: Date, offset = 0) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset)
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-')
}

function period(days: number) {
  const today = new Date()
  return { from: localDate(today), through: localDate(today, days - 1) }
}

export function Broadcasts() {
  const { tournament } = useTournamentOutlet()
  const [dates, setDates] = useState(() => period(7))
  const [missing, setMissing] = useState(false)
  const { from, through } = dates
  // Границы считаем в местном времени устройства, включая весь последний день.
  const start = new Date(from + 'T00:00')
  const end = new Date(through + 'T00:00')
  end.setDate(end.getDate() + 1)
  const valid = !!from && !!through && start < end && end.getTime() - start.getTime() <= 32 * 86_400_000
  const broadcasts = useQuery({
    queryKey: ['broadcasts', tournament.id, from, through, start.getTimezoneOffset(), end.getTimezoneOffset()],
    queryFn: () => getBroadcasts(tournament.id, start.toISOString(), end.toISOString()),
    enabled: valid,
  })
  const all = broadcasts.data ?? []
  const matches = missing ? all.filter((m) => !m.hasKey) : all
  const configured = all.filter((m) => m.hasKey).length
  const days = new Map<string, BroadcastMatch[]>()
  for (const match of matches) {
    const day = localDate(new Date(match.startsAt))
    const rows = days.get(day) ?? []
    rows.push(match)
    days.set(day, rows)
  }

  return (
    <Card title="Трансляции" flush actions={
      valid && all.length > 0 && (
        <Badge tone={configured === all.length ? 'success' : 'neutral'}>Ключи {configured} из {all.length}</Badge>
      )
    }>
      <div className="broadcast-toolbar">
        <div className="broadcast-filters">
          <label>С<input type="date" value={from} onChange={(e) => setDates({ ...dates, from: e.target.value })} /></label>
          <label>По<input type="date" value={through} onChange={(e) => setDates({ ...dates, through: e.target.value })} /></label>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setDates(period(1))}>Сегодня</button>
            <button type="button" className="secondary" onClick={() => setDates(period(7))}>7 дней</button>
          </div>
          <label className="check">
            <input type="checkbox" checked={missing} onChange={(e) => setMissing(e.target.checked)} />
            Без ключа
          </label>
        </div>
        <p className="hint">Часовой пояс · {Intl.DateTimeFormat().resolvedOptions().timeZone}. Для PRISM скопируйте ключ вещания и ссылку на оверлей.</p>
      </div>
      {!valid ? <p className="error broadcast-range-error">Выберите даты по порядку в пределах 32 дней.</p>
        : broadcasts.isPending ? <Loading />
        : broadcasts.isError ? <div className="broadcast-toolbar"><ErrorText error={broadcasts.error} />
          <button type="button" className="secondary" onClick={() => void broadcasts.refetch()}>Повторить</button></div>
        : !all.length ? <EmptyState title="На эти даты матчей нет">Выберите другой период или добавьте матчи в расписание.</EmptyState>
        : !matches.length ? <EmptyState icon="check" title="Все ключи добавлены" action={
          <button type="button" className="secondary" onClick={() => setMissing(false)}>Показать все матчи</button>
        } />
        : Array.from(days, ([date, rows]) => (
          <section key={date} className="broadcast-day">
            <h3>{dateLabel.format(new Date(rows[0].startsAt))}</h3>
            {rows.map((match) => (
              <BroadcastRow key={match.matchId} match={match} />
            ))}
          </section>
        ))}
    </Card>
  )
}

function BroadcastRow({ match }: { match: BroadcastMatch }) {
  const { tournament } = useTournamentOutlet()
  const confirm = useConfirm()
  const client = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const [notice, setNotice] = useState('')
  const [manual, setManual] = useState<{ label: string; value: string } | null>(null)
  const title = `${match.home.name} — ${match.away.name}`
  const division = tournament.divisions.find((d) => d.id === match.divisionId)
  const time = timeLabel.format(new Date(match.startsAt))

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(''), 3500)
    return () => window.clearTimeout(timeout)
  }, [notice])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setNotice('')
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  async function copy(kind: 'key' | 'overlay') {
    const value = kind === 'key'
      ? (await getBroadcastKey(tournament.id, match.matchId)).key
      : overlayUrl(match.number)
    if (await copyText(value)) {
      setNotice(kind === 'key' ? 'Ключ скопирован' : 'Ссылка на оверлей скопирована')
    } else {
      setManual({ label: kind === 'key' ? 'Ключ вещания' : 'Ссылка на оверлей', value })
    }
  }

  async function update(key: string | null) {
    if (key === null) {
      if (!await confirm({ title: 'Удалить ключ вещания?', message: title, danger: true, confirmLabel: 'Удалить' })) return
      await deleteBroadcastKey(tournament.id, match.matchId)
    } else {
      await saveBroadcastKey(tournament.id, match.matchId, key)
    }
    setEditing(false)
    setNotice(key === null ? 'Ключ удалён' : 'Ключ сохранён')
    await client.invalidateQueries({ queryKey: ['broadcasts', tournament.id] })
  }

  function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault()
    const value = String(new FormData(e.currentTarget).get('streamKey') ?? '')
    void run(() => update(value))
  }

  return (
    <article className="broadcast-row" aria-label={`${time} · ${title}`}>
      <div className="broadcast-match">
        <div className="broadcast-time"><time dateTime={match.startsAt}>{time}</time><small>№ {match.number}</small></div>
        <div className="broadcast-teams">
          {[match.home, match.away].map((team, index) => (
            <div key={index}><LogoBadge name={team.name} src={team.logoUrl} size="sm" />{team.name}</div>
          ))}
          {tournament.divisions.length > 1 && <small>{division?.name}</small>}
        </div>
        <Badge tone={match.hasKey ? 'success' : 'neutral'}>{match.hasKey ? 'Есть ключ' : 'Без ключа'}</Badge>
      </div>
      <div className="actions broadcast-controls">
        {match.hasKey && <button type="button" disabled={busy} onClick={() => void run(() => copy('key'))}>Копировать ключ</button>}
        <button type="button" className={match.hasKey ? 'ghost' : ''} disabled={busy}
          onClick={() => { setError(null); setNotice(''); setEditing(true) }}>
          {!match.hasKey && <Icon name="plus" size={16} />}{match.hasKey ? 'Изменить' : 'Добавить ключ'}
        </button>
        <button type="button" className="secondary" disabled={busy} onClick={() => void run(() => copy('overlay'))}>
          Копировать оверлей
        </button>
      </div>
      {!editing && <ErrorText error={error} />}
      {notice && <span className="broadcast-notice" role="status"><Icon name="check" size={16} />{notice}</span>}
      {editing && (
        <Modal open size="sm" title={match.hasKey ? 'Заменить ключ' : 'Добавить ключ'}
          onClose={() => { if (!busy) { setEditing(false); setError(null) } }}>
          <form onSubmit={submit} autoComplete="off">
            <strong>{time} · {title}</strong>
            <label>Ключ вещания VK Видео
              <input type="password" autoComplete="new-password" name="streamKey" placeholder="Вставьте Stream Key"
                required autoFocus maxLength={1024} disabled={busy} />
            </label>
            <p className="hint">Адрес RTMP остаётся в PRISM. {match.hasKey && 'При сохранении предыдущий ключ будет заменён.'}</p>
            <ErrorText error={error} />
            <div className="actions">
              <button type="submit" disabled={busy}>Сохранить</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => { setEditing(false); setError(null) }}>Отмена</button>
              {match.hasKey && <button type="button" className="danger" disabled={busy} onClick={() => void run(() => update(null))}>Удалить</button>}
            </div>
          </form>
        </Modal>
      )}
      {manual && (
        <Modal open size="sm" title={manual.label} onClose={() => setManual(null)}>
          <p>Браузер не разрешил копирование. Скопируйте значение вручную.</p>
          <details>
            <summary>Показать для копирования</summary>
            <input aria-label={manual.label} readOnly value={manual.value} onFocus={(e) => e.target.select()} />
          </details>
        </Modal>
      )}
    </article>
  )
}
