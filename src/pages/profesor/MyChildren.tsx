import { useState } from 'react'
import { Badge, Button, Card, EmptyState, ErrorBox, Input, Loading, PageHeader, Select } from '../../components/ui'
import { matches } from '../admin/admin'
import FeedbackButton from './FeedbackButton'
import { ageLabel, gradeLabel, useRoster } from './roster'
import { bucharestNow } from './schedule'

export default function MyChildren() {
  const { data, error, refetch } = useRoster()
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('')
  const today = bucharestNow().day
  if (error) return <ErrorBox message={error} onRetry={refetch} />
  if (!data) return <Loading />
  const rows = data.pupils.filter(child => matches(child.full_name, search)
    && (!group || child.groups.some(g => g.id === group)))

  return <>
    <PageHeader title="Copiii mei" subtitle="Feedbackul individual se păstrează separat de cel de la ședințe." />
    {!data.pupils.length ? <EmptyState title="Nu ai copii activi în grupele tale" /> :
      <Card padded={false}>
        <div className="grid items-center gap-3 border-b border-slate-100 p-4 sm:grid-cols-2">
          <Input type="search" aria-label="Caută după nume" placeholder="Caută după nume"
            value={search} onChange={event => setSearch(event.target.value)} />
          <Select aria-label="Filtrează după grupă" value={group} onChange={event => setGroup(event.target.value)}>
            <option value="">Toate grupele</option>
            {data.groups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
          </Select>
        </div>
        {!rows.length && <EmptyState title="Niciun copil găsit" action={
          <Button variant="secondary" onClick={() => { setGroup(''); setSearch('') }}>Șterge filtrele</Button>
        } />}
        <ul className="divide-y divide-slate-100">
          {rows.map(child => <li key={child.id} className="flex flex-wrap items-center gap-4 px-5 py-4">
            <span aria-hidden="true" className="hidden size-11 shrink-0 place-items-center rounded-full bg-brand-50 font-semibold text-brand-700 sm:grid">
              {child.full_name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('')}
            </span>
            <div className="min-w-36 flex-1">
              <h2 className="font-semibold wrap-anywhere">{child.full_name}</h2>
              <div className="my-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                <Badge tone="brand">{gradeLabel(child.grade)}</Badge>
                {ageLabel(child.birth_date, today)}
              </div>
              {child.groups.map(g => <p key={g.id} className="text-sm wrap-anywhere text-slate-500">{g.name}</p>)}
            </div>
            <FeedbackButton child={child} groupId={null} disabled={false} />
          </li>)}
        </ul>
      </Card>}
  </>
}
