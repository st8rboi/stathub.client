import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '@/features/auth/authContext'
import { useTournamentOutlet } from '@/features/tournaments/tournamentOutlet'
import { useCurrentSubscription } from '@/features/subscription/hooks'
import { publicSiteOrigin } from '@/shared/lib/publicSite'
import { ErrorText } from '@/shared/ui/ErrorText'
import { Badge, Card, EmptyState, Loading } from '@/shared/ui/layout'
import preview from '../broadcast-artwork.png'
import { broadcastTemplate } from '../broadcastTemplates'
import { Broadcasts } from '../Broadcasts'
import { SchedulePostDialog } from '../SchedulePostDialog'

function PremiumPreview() {
  return (
    <section className="card media-preview">
      <div>
        <Badge tone="info">Premium</Badge>
        <h2>Графика для соцсетей и трансляций</h2>
        <p>Подготовьте расписание тура и анонсы матчей в PNG. Названия команд, эмблемы и время игр подставятся из турнира.</p>
        <p>Сохраняйте ключи вещания по матчам и копируйте ссылки на табло для PRISM или OBS.</p>
        <div className="actions">
          <Link className="media-upgrade" to="/subscription#premium">Условия Premium</Link>
          <a href={`${publicSiteOrigin()}/overlay.html?demo&bg`} target="_blank" rel="noopener noreferrer">
            Демо оверлея ↗
          </a>
        </div>
      </div>
      <figure>
        <svg viewBox="0 0 1280 720" role="img" aria-label="Пример анонса матча Север — Зенит, 18 мая в 19:30">
          <image href={preview} width="1280" height="720" />
          <g fill="currentColor" fontFamily="Broadcast Roboto Condensed, sans-serif" fontSize="66" fontWeight="700">
            <text x="350" y="247">СЕВЕР</text>
            <text x="350" y="497">ЗЕНИТ</text>
            <g textAnchor="middle">
              <circle cx="210" cy="222" r="80" />
              <circle cx="210" cy="472" r="80" />
              <g fill="var(--navy)">
                <text x="210" y="245">С</text>
                <text x="210" y="495">З</text>
              </g>
              <text x="1016" y="295" fontSize="58">18 МАЯ</text>
              <text x="1016" y="406" fontSize="104">19:30</text>
              <text x="1016" y="470" fontSize="32">«ЗВЕЗДА-2»</text>
            </g>
          </g>
        </svg>
        <figcaption className="hint">Пример превью трансляции</figcaption>
      </figure>
    </section>
  )
}

export default function TournamentMediaPage() {
  const current = useCurrentSubscription()
  if (current.isPending) return <Loading />
  if (current.isError) return <ErrorText error={current.error} />
  return current.canUseMedia ? <MediaTools /> : <PremiumPreview />
}

function MediaTools() {
  const { tournament } = useTournamentOutlet()
  const { user } = useAuth()
  const [dialog, setDialog] = useState<'schedule' | 'broadcast' | null>(null)

  if (tournament.stages.length === 0) {
    return (
      <EmptyState icon="layers" title="В турнире пока нет этапов" action={<Link to="..">Перейти к этапам</Link>}>
        Материалы для публикации можно будет подготовить, когда появится расписание матчей.
      </EmptyState>
    )
  }

  const hasBroadcastDivision = tournament.divisions.some(({ name }) => broadcastTemplate(name))

  return (
    <>
      <Card title="Материалы для публикации">
        <div className="actions">
          <button type="button" onClick={() => setDialog('schedule')}>
            Расписание для поста
          </button>
          {hasBroadcastDivision && (
            <button type="button" className="secondary" onClick={() => setDialog('broadcast')}>
              Превью трансляций
            </button>
          )}
        </div>
        {dialog && (
          <SchedulePostDialog
            tournamentId={tournament.id}
            broadcastMode={dialog === 'broadcast'}
            onClose={() => setDialog(null)}
          />
        )}
      </Card>
      {user?.role === 'Organizer' && <Broadcasts key={tournament.id} />}
    </>
  )
}
