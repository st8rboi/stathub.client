import { useState } from 'react'
import { Link } from 'react-router'
import { useTournamentOutlet } from '@/features/tournaments/tournamentOutlet'
import { Card, EmptyState } from '@/shared/ui/layout'
import { broadcastTemplate } from '../broadcastTemplates'
import { SchedulePostDialog } from '../SchedulePostDialog'

export default function TournamentMediaPage() {
  const { tournament } = useTournamentOutlet()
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
  )
}
