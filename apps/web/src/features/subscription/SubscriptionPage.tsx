import { Navigate } from 'react-router'
import { useAuth } from '@/features/auth/authContext'
import { ErrorText } from '@/shared/ui/ErrorText'
import { Badge, Loading, PageHeader } from '@/shared/ui/layout'
import { canViewSubscription, useCurrentSubscription, usePlans } from './hooks'
import { LeagueLimitNotice, LeagueUsage, PlanStatus } from './PlanStatus'

export default function SubscriptionPage() {
  const { user } = useAuth()
  if (!canViewSubscription(user)) return <Navigate to="/" replace />
  return (
    <>
      <PageHeader title="Подписка" meta={user?.tenantName} />
      <SubscriptionDetails />
    </>
  )
}

function SubscriptionDetails() {
  const current = useCurrentSubscription()
  const plans = usePlans()
  const value = current.data
  const plan = value?.subscription.effectivePlan

  return (
    <>
      <ErrorText error={current.error} />
      {current.isPending && <Loading />}
      {value && (
        <>
          <section className="subscription-summary">
            <div>
              <span>Текущий тариф</span>
              <h2>{plan}</h2>
              <PlanStatus value={value.subscription} />
            </div>
            <div>
              <strong><LeagueUsage value={value} /></strong>
              <p>Учитываются черновики и опубликованные лиги.</p>
              <p>Лиги в архиве не занимают место.</p>
            </div>
          </section>
          <LeagueLimitNotice value={value} showLink={false} />
        </>
      )}

      <h2>Тарифы организации</h2>
      <ErrorText error={plans.error} />
      {plans.isPending && <Loading />}
      <div className="plan-grid">
        {plans.data?.map((item) => (
          <section className="card plan-option" key={item.plan} aria-current={item.plan === plan}>
            <div className="card-head">
              <h3>{item.plan}</h3>
              {item.plan === plan && <Badge tone="success">Ваш тариф</Badge>}
            </div>
            <div className="card-body">
              <strong>{item.plan === 'Start' ? 'Бесплатный' : 'Платный'}</strong>
              <div>Активных лиг — {item.activeLeagueLimit ?? 'без лимита'}</div>
              <div>Взносы — {item.canManageFinance ? 'управление' : 'только просмотр'}</div>
            </div>
          </section>
        ))}
      </div>
      <p>Чтобы сменить или продлить тариф для всех лиг организации, обратитесь к администратору платформы.</p>
      <p className="muted">
        После окончания платной подписки её возможности сохраняются ещё 7 дней. Затем включается Start.
        Все лиги и история начислений сохраняются.
      </p>
    </>
  )
}
