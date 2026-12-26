import { useState } from 'react'
import { useAuth } from '@/features/auth/authContext'
import { useOrganizations, usePlans } from '@/features/subscription/hooks'
import { PlanBadge, PlanStatus } from '@/features/subscription/PlanStatus'
import type { Organization, Plan } from '@/features/subscription/types'
import { BrandMark } from '@/shared/ui/BrandMark'
import { ErrorText } from '@/shared/ui/ErrorText'
import { Icon } from '@/shared/ui/Icon'
import { Badge, EmptyState, Loading, PageHeader } from '@/shared/ui/layout'
import { SubscriptionForm } from './SubscriptionForm'

export default function PlatformPage() {
  const { user, logout } = useAuth()
  const organizations = useOrganizations()
  const plans = usePlans()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Plan | null>(null)
  const [selectedId, setSelectedId] = useState<string>()
  const [saved, setSaved] = useState('')
  const refreshing = plans.isFetching || organizations.isFetching
  const all = organizations.data ?? []
  const selected = all.find((item) => item.id === selectedId)
  const term = search.trim().toLowerCase()
  const matches = all.filter((item) => [item.name, item.slug, item.id].some((field) => field.toLowerCase().includes(term)))
  const visible = matches.filter((item) => !filter || item.subscription.effectivePlan === filter)

  return (
    <>
      <header className="platform-bar">
        <div className="platform-width">
          <div className="brand">
            <BrandMark className="brand-mark" />
            <span className="brand-text">
              <span className="brand-name">Статхаб</span>
              <span className="brand-sub">Суперадминистратор</span>
            </span>
          </div>
          <span className="platform-user">{user?.displayName}</span>
          <button type="button" className="icon-button" aria-label="Выйти" title="Выйти" onClick={() => void logout()}>
            <Icon name="logout" />
          </button>
        </div>
      </header>
      <main className="platform-width platform-main">
        <PageHeader
          title="Подписки организаций"
          meta="Тариф действует для всех лиг организации. Время указано в вашем часовом поясе."
          actions={
            <button
              type="button"
              className="secondary"
              disabled={refreshing}
              onClick={() => {
                void organizations.refetch()
                void plans.refetch()
              }}
            >
              {refreshing ? 'Обновляем…' : 'Обновить'}
            </button>
          }
        />
        {saved && <p className="plan-saved" role="status">{saved}</p>}
        <ErrorText error={organizations.error ?? plans.error} />
        {(organizations.isPending || plans.isPending) && <Loading />}
        {organizations.data && plans.data && (
          <>
            <div className="toolbar platform-toolbar">
              <div className="chips" role="group" aria-label="Действующий тариф">
                <button type="button" className="chip" aria-pressed={!filter} onClick={() => setFilter(null)}>
                  Все <span className="chip-count">{matches.length}</span>
                </button>
                {plans.data.map(({ plan }) => (
                  <button type="button" className="chip" key={plan} aria-pressed={filter === plan}
                    onClick={() => setFilter(plan)}>
                    {plan}
                    <span className="chip-count">
                      {matches.filter((item) => item.subscription.effectivePlan === plan).length}
                    </span>
                  </button>
                ))}
              </div>
              <div className="search-field">
                <Icon name="search" size={18} />
                <input type="search" aria-label="Поиск организаций" placeholder="Название, адрес или ID"
                  value={search} onChange={(event) => setSearch(event.target.value)} />
              </div>
            </div>
            {visible.length > 0 ? (
              <OrganizationsTable items={visible} onSelect={(id) => {
                setSaved('')
                setSelectedId(id)
              }} />
            ) : all.length === 0 ? (
              <EmptyState title="Организаций пока нет" />
            ) : (
              <EmptyState title="Организации не найдены" action={
                <button className="secondary" onClick={() => { setSearch(''); setFilter(null) }}>Сбросить фильтры</button>
              } />
            )}
          </>
        )}
        {selected && plans.data && (
          <SubscriptionForm
            key={selected.id}
            organization={selected}
            plans={plans.data}
            onClose={() => setSelectedId(undefined)}
            onSaved={(plan) => {
              setSaved(`Для «${selected.name}» сохранён тариф ${plan}.`)
              setSelectedId(undefined)
            }} />
        )}
      </main>
    </>
  )
}

function OrganizationsTable({ items, onSelect }: { items: Organization[]; onSelect: (id: string) => void }) {
  return (
    <table className="stack-table organizations">
      <thead>
        <tr>
          <th>Организация</th>
          <th>Тариф</th>
          <th>Срок действия</th>
          <th><span className="visually-hidden">Подписка</span></th>
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.id}>
            <td className="cell-wide">
              <strong>{item.name}</strong>{' '}
              {item.status === 'Suspended' && <Badge tone="danger">Заблокирована</Badge>}
              <div className="hint">{item.slug}</div>
            </td>
            <td><PlanBadge plan={item.subscription.effectivePlan} /></td>
            <td className="platform-expiry"><PlanStatus value={item.subscription} /></td>
            <td className="actions-cell">
              <button type="button" className="secondary" aria-label={`Управлять подпиской — ${item.name}`}
                onClick={() => onSelect(item.id)}>
                Управлять <Icon name="chevron-right" size={16} />
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
