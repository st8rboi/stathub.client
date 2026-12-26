import { useState, type FormEvent } from 'react'
import { useAssignSubscription, useHistory } from '@/features/subscription/hooks'
import { Expiry, PlanBadge, PlanStatus } from '@/features/subscription/PlanStatus'
import type { Assignment, Organization, Plan, PlanLimits } from '@/features/subscription/types'
import { formatDate, formatTime, toLocalInputValue } from '@/shared/lib/format'
import { useConfirm } from '@/shared/ui/confirmContext'
import { ErrorText } from '@/shared/ui/ErrorText'
import { Loading } from '@/shared/ui/layout'
import { Modal } from '@/shared/ui/Modal'

interface Props {
  organization: Organization
  plans: PlanLimits[]
  onClose: () => void
  onSaved: (plan: Plan) => void
}

export function SubscriptionForm({ organization, plans, onClose, onSaved }: Props) {
  const { subscription, id } = organization
  const assign = useAssignSubscription(id)
  const confirm = useConfirm()
  const [plan, setPlan] = useState(subscription.effectivePlan)
  const initialExpiry = subscription.expiresAtUtc ? toLocalInputValue(new Date(subscription.expiresAtUtc)) : ''
  const [expiry, setExpiry] = useState(initialExpiry)
  const [error, setError] = useState('')
  const selected = plans.find((item) => item.plan === plan)
  const unchanged = plan === subscription.effectivePlan && (plan === 'Start' || expiry === initialExpiry)

  function setPeriod(months: number, now: number) {
    // Продлеваем текущий тариф с его окончания. При смене тарифа отсчёт начинается сегодня.
    const currentEnd = subscription.expiresAtUtc ? Date.parse(subscription.expiresAtUtc) : 0
    const end = new Date(plan === subscription.effectivePlan ? Math.max(now, currentEnd) : now)
    const day = end.getDate()
    end.setMonth(end.getMonth() + months + 1, 0)
    end.setDate(Math.min(day, end.getDate()))
    setExpiry(toLocalInputValue(end))
    setError('')
    assign.reset()
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (assign.isPending || !selected || unchanged) return
    setError('')
    let body: Assignment
    if (plan === 'Start') {
      body = { plan }
    } else {
      const end = new Date(expiry)
      if (!(end.getTime() > Date.now()) || toLocalInputValue(end) !== expiry) {
        setError('Укажите будущую дату и время окончания подписки.')
        return
      }
      body = { plan, expiresAtUtc: end.toISOString() }
    }

    const ok = await confirm({
      title: `Назначить ${plan} для «${organization.name}»?`,
      message: body.plan === 'Start'
        ? 'Платные возможности отключатся сразу во всех лигах. Лиги и история начислений сохранятся.'
        : `Тариф вступит в силу сразу и будет действовать до ${formatDate(body.expiresAtUtc)}, ${formatTime(body.expiresAtUtc)}. Затем начнётся льготный период на 7 дней.`,
      confirmLabel: 'Назначить тариф',
      danger: plan === 'Start',
    })
    if (ok) assign.mutate(body, { onSuccess: (value) => onSaved(value.effectivePlan) })
  }

  return (
    <Modal open onClose={() => { if (!assign.isPending) onClose() }} title={organization.name} variant="drawer">
      <p className="mono">{id}</p>
      <p className="actions">
        <PlanBadge plan={subscription.effectivePlan} />
        <PlanStatus value={subscription} />
      </p>
      <h3>Изменить подписку</h3>
      <form onSubmit={save}>
        <fieldset className="plain" disabled={assign.isPending}>
          <div className="chips" role="group" aria-label="Новый тариф">
            {plans.map((item) => (
              <button type="button" className="chip" key={item.plan} aria-pressed={item.plan === plan}
                onClick={() => {
                  setPlan(item.plan)
                  setError('')
                  assign.reset()
                }}>
                {item.plan}
              </button>
            ))}
          </div>
          {selected && (
            <div className="hint">
              Активных лиг — {selected.activeLeagueLimit ?? 'без лимита'}. Сотрудников — {selected.staffLimit ?? 'без лимита'}.
              {' '}Взносы — {selected.canManageFinance ? 'управление' : 'только просмотр'}.
              {' '}Медиа и OBS — {selected.canUseMedia ? 'доступны' : 'недоступны'}.
            </div>
          )}
          {selected && selected.prices.length > 0 && (
            <div className="chips" role="group" aria-label="Рассчитать дату окончания">
              {selected.prices.map(({ months, rubles }) => (
                <button type="button" className="chip" key={months} onClick={() => setPeriod(months, Date.now())}>
                  {months} мес. · {rubles.toLocaleString('ru-RU')} ₽
                </button>
              ))}
            </div>
          )}
          {plan !== 'Start' && (
            <label>
              Срок действия до
              <input type="datetime-local" required value={expiry} max="9999-12-23T23:59"
                onChange={(event) => {
                  setExpiry(event.target.value)
                  setError('')
                  assign.reset()
                }} />
              <span className="hint">Местное время ({Intl.DateTimeFormat().resolvedOptions().timeZone}). После этой даты даётся 7 дней на продление.</span>
            </label>
          )}
          {error && <span className="error" role="alert">{error}</span>}
          <ErrorText error={assign.error} />
          <button type="submit" disabled={!selected || unchanged}>
            {assign.isPending ? 'Сохраняем…' : 'Сохранить изменения'}
          </button>
        </fieldset>
      </form>
      <History id={id} />
    </Modal>
  )
}

function History({ id }: { id: string }) {
  const history = useHistory(id)
  return (
    <>
      <h3>История назначений</h3>
      <ErrorText error={history.error} />
      {history.isPending && <Loading />}
      {history.data?.length === 0 && <p className="hint">Назначений пока нет. По умолчанию действует Start.</p>}
      {history.data?.map((entry) => (
        <div className="plan-event" key={entry.id}>
          <div className="actions"><PlanBadge plan={entry.plan} /> <Expiry iso={entry.changedAtUtc} /></div>
          <div>{entry.expiresAtUtc ? <>До <Expiry iso={entry.expiresAtUtc} /></> : 'Бессрочно'}</div>
          <div className="hint">ID администратора <span className="mono">{entry.changedByUserId}</span></div>
        </div>
      ))}
    </>
  )
}
