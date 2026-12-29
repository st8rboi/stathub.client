import { useState } from 'react'
import { ErrorText } from '@/shared/ui/ErrorText'
import { Card } from '@/shared/ui/layout'
import { useUpdateStage } from '../hooks'
import type { Stage, Tiebreaker, Tournament } from '../types'

const defaults: Tiebreaker[] = ['GoalDifference', 'HeadToHead', 'GoalsScored']
const labels: Record<Tiebreaker, string> = {
  GoalDifference: 'Разница мячей',
  HeadToHead: 'Личные встречи',
  GoalsScored: 'Забитые мячи',
}

export function StageTiebreakersCard({ tournament, stage }: { tournament: Tournament; stage: Stage }) {
  const update = useUpdateStage(tournament.leagueId, tournament.id)
  const [draft, setDraft] = useState<Tiebreaker[] | null>(null)
  const saved = [...new Set([...(stage.tiebreakers ?? []), ...defaults])]
  const order = draft ?? saved
  const editable = stage.tiebreakers != null && (tournament.status === 'Scheduled' || tournament.status === 'Active')
  const changed = order.some((item, index) => item !== saved[index])

  function move(index: number, offset: number) {
    const next = [...order]
    next.splice(index + offset, 0, ...next.splice(index, 1))
    setDraft(next)
    update.reset()
  }

  function save() {
    const { id, divisionId: _division, order: _order, groups: _groups, ...body } = stage
    update.mutate({ stageId: id, body: { ...body, tiebreakers: order } }, { onSuccess: () => setDraft(null) })
  }

  return (
    <Card title="При равенстве очков">
      <p className="hint">Показатели сравниваются сверху вниз. Изменения затронут и сыгранные матчи этапа.</p>
      <ol aria-live="polite">
        {order.map((item, index) => (
          <li key={item}>
            <div className="danger-row">
              <span>{labels[item]}</span>
              {editable && (
                <div className="actions">
                  {[-1, 1].map((offset) => (
                    <button
                      key={offset}
                      type="button"
                      className="secondary"
                      aria-label={`${labels[item]} — ${offset < 0 ? 'выше' : 'ниже'}`}
                      disabled={update.isPending || index + offset < 0 || index + offset >= order.length}
                      onClick={() => move(index, offset)}
                    >
                      {offset < 0 ? '↑' : '↓'}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className="hint">В личных встречах учитываются очки, затем разница мячей в играх между равными командами.</p>
      {editable && changed && (
        <div className="actions">
          <button type="button" disabled={update.isPending} onClick={save}>
            {update.isPending ? 'Сохранение…' : 'Сохранить порядок'}
          </button>
          <button type="button" className="secondary" disabled={update.isPending} onClick={() => {
            setDraft(null)
            update.reset()
          }}>
            Отмена
          </button>
        </div>
      )}
      <ErrorText error={update.error} />
    </Card>
  )
}
