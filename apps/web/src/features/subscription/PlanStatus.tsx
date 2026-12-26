import { Link } from 'react-router'
import { formatDate, formatTime, plural } from '@/shared/lib/format'
import { Badge } from '@/shared/ui/layout'
import { ErrorText } from '@/shared/ui/ErrorText'
import type { CurrentSubscription, Plan, Subscription } from './types'

export function Expiry({ iso }: { iso: string }) {
  return <time dateTime={iso}>{formatDate(iso)}, {formatTime(iso)}</time>
}

export function PlanBadge({ plan }: { plan: Plan }) {
  return <Badge tone={plan === 'Premium' ? 'info' : plan === 'Pro' ? 'success' : 'neutral'}>{plan}</Badge>
}

export function PlanStatus({ value }: { value: Subscription }) {
  if (value.inGracePeriod && value.graceEndsAtUtc) {
    return <span className="plan-warning">Льготный период до <Expiry iso={value.graceEndsAtUtc} /></span>
  }
  if (value.assignedPlan !== value.effectivePlan && value.graceEndsAtUtc) {
    return <span>{value.assignedPlan} завершён <Expiry iso={value.graceEndsAtUtc} /></span>
  }
  return value.expiresAtUtc ? <>До <Expiry iso={value.expiresAtUtc} /></> : <>Бессрочно</>
}

export function LeagueUsage({ value }: { value: CurrentSubscription }) {
  const { activeLeagues, subscription: { activeLeagueLimit: limit } } = value
  return <span>Активных лиг {activeLeagues}{limit === null ? ' · без лимита' : ` из ${limit}`}</span>
}

export function LeagueLimitNotice({ value, showLink = true }: { value: CurrentSubscription; showLink?: boolean }) {
  const { activeLeagues, subscription: { activeLeagueLimit: limit } } = value
  if (limit === null || activeLeagues < limit) return null
  return (
    <p className="notice">
      {activeLeagues > limit ? 'Лимит превышен. Существующие лиги останутся доступны.' : 'Лимит активных лиг исчерпан.'}{' '}
      Чтобы создать новую, отправьте в архив {plural(activeLeagues - limit + 1, ['лигу', 'лиги', 'лиг'])} или{' '}
      {showLink ? <Link to="/subscription">смените тариф</Link> : 'смените тариф'}.
    </p>
  )
}

export function FinanceNotice({ value, error }: { value?: CurrentSubscription; error: unknown }) {
  if (error) return <ErrorText error={error} />
  if (!value || value.subscription.canManageFinance) return null
  return (
    <p className="notice">
      На тарифе {value.subscription.effectivePlan} доступен только просмотр. Автоматические взносы отключены.{' '}
      <Link to="/subscription">Сравнить тарифы</Link>
    </p>
  )
}
