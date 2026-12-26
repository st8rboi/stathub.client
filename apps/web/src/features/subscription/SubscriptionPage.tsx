import { useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router'
import { useAuth } from '@/features/auth/authContext'
import { ErrorText } from '@/shared/ui/ErrorText'
import { Badge, Loading, PageHeader } from '@/shared/ui/layout'
import { Icon } from '@/shared/ui/Icon'
import { canViewSubscription, useCurrentSubscription, usePlans, useStaffCount } from './hooks'
import { LeagueLimitNotice, LeagueUsage, PlanStatus } from './PlanStatus'
import type { PlanLimits } from './types'

const periods = [
  { months: 1, title: 'Месяц' },
  { months: 6, title: '6 месяцев' },
  { months: 12, title: 'Год' },
]

function PlanCard({ item, active, months }: { item: PlanLimits; active: boolean; months: number }) {
  const price = item.prices.find((option) => option.months === months)
  const monthly = item.prices.find((option) => option.months === 1)
  const savings = monthly && price ? monthly.rubles * months - price.rubles : 0
  const features = [
    { label: 'Назначение администраторов', enabled: item.canAppointAdmins },
    { label: 'Экспорт статистики в Excel', enabled: item.canExportStatistics },
    { label: 'Медиа и оверлеи OBS', enabled: item.canUseMedia },
  ]
  return (
    <section className="card plan-option" id={item.plan.toLowerCase()} aria-current={active}>
      <div className="card-head">
        <h3>{item.plan}</h3>
        {active && <Badge tone="success">Ваш тариф</Badge>}
      </div>
      <div className="card-body">
        <strong className="plan-price">
          {item.plan === 'Start' ? 'Бесплатно' : price ? `${price.rubles.toLocaleString('ru-RU')} ₽` : '—'}
        </strong>
        <span className="hint">
          {item.plan === 'Start' ? 'Без ограничения срока' :
            savings > 0 ? `Экономия ${savings.toLocaleString('ru-RU')} ₽ за период` : 'За месяц для всей организации'}
        </span>
        <div className="plan-allowance">
          <div>Активных лиг — <b>{item.activeLeagueLimit ?? 'без лимита'}</b></div>
          <div>Сотрудников — <b>{item.staffLimit ?? 'без лимита'}</b></div>
          <div>Взносы — {item.canManageFinance ? 'управление' : 'только просмотр'}</div>
        </div>
        {features.map(({ label, enabled }) => (
          <span key={label} className={enabled ? 'plan-feature' : 'plan-feature muted'}>
            <Icon name={enabled ? 'check' : 'close'} size={16} />
            <span className="visually-hidden">{enabled ? 'Доступно' : 'Недоступно'} </span>
            {label}
          </span>
        ))}
      </div>
    </section>
  )
}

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
  const staff = useStaffCount()
  const [months, setMonths] = useState(1)
  const value = current.data
  const plan = value?.subscription.effectivePlan
  const { hash } = useLocation()

  // Карточки появляются после запроса, когда браузер уже попробовал перейти к якорю.
  useEffect(() => {
    if (hash === '#premium' && plans.isSuccess && !current.isPending) {
      document.getElementById('premium')?.scrollIntoView({ block: 'center' })
    }
  }, [hash, plans.isSuccess, current.isPending])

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
            <div>
              <strong>{staff === null ? 'Число сотрудников недоступно' : (
                <>Сотрудников {staff ?? '…'}{value.subscription.staffLimit === null
                  ? ' · без лимита' : ` из ${value.subscription.staffLimit}`}</>
              )}</strong>
              <p>Учитываются администраторы, судьи и статистики. Один человек занимает одно место.</p>
            </div>
          </section>
          {value.subscription.staffLimit !== null && typeof staff === 'number' && staff > value.subscription.staffLimit && (
            <p className="notice">
              Лимит сотрудников превышен. Текущие назначения сохраняются.
              Чтобы добавить сотрудника, освободите место или смените тариф.
            </p>
          )}
          <LeagueLimitNotice value={value} showLink={false} />
        </>
      )}

      <div className="plan-heading">
        <h2>Тарифы организации</h2>
        <div className="chips" role="group" aria-label="Срок подписки">
          {periods.map((period) => (
            <button type="button" className="chip" key={period.months} aria-pressed={months === period.months}
              onClick={() => setMonths(period.months)}>
              {period.title}
            </button>
          ))}
        </div>
      </div>
      <p>На всех тарифах доступны судейство, публичные результаты и любое число турниров, команд и игроков.</p>
      <ErrorText error={plans.error} />
      {plans.isPending && <Loading />}
      <div className="plan-grid" aria-live="polite">
        {plans.data?.map((item) => (
          <PlanCard key={item.plan} item={item} active={item.plan === plan} months={months} />
        ))}
      </div>
      <p>Чтобы сменить или продлить тариф для всех лиг организации, обратитесь к администратору платформы.</p>
      <p className="muted">
        После окончания платной подписки её возможности сохраняются ещё 7 дней. Затем включается Start.
        Лиги, назначения сотрудников и история начислений сохраняются.
      </p>
    </>
  )
}
