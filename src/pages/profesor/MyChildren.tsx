import { useState } from 'react'
import { Avatar } from '../../components/Avatar'
import { Badge, Button, Card, EmptyState, ErrorBox, Input, Loading, PageHeader, Select } from '../../components/ui'
import { useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { SubmissionView } from '../../lib/types'
import { matches } from '../admin/admin'
import FeedbackButton from './FeedbackButton'
import { ageLabel, gradeLabel, rosterTitle, useRoster } from './roster'
import { bucharestNow } from './schedule'
import { groupBy } from './scores'
import { ScoreSummary, SheetResults } from './ScoreSummary'

export default function MyChildren() {
  const { data, error, refetch } = useRoster()
  // RLS-ul întoarce doar fișele copiilor din grupele profesorului.
  const results = useQuery(() => supabase.from('v_submissions').select('*')
    .order('due_at', { ascending: false, nullsFirst: false }).order('worksheet_title')
    .overrideTypes<SubmissionView[], { merge: false }>(), [])
  const byChild = groupBy(results.data ?? [], s => s.child_id)
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('')
  const today = bucharestNow().day
  if (error) return <ErrorBox message={error} onRetry={refetch} />
  if (!data) return <Loading />
  const rows = data.pupils.filter(child => matches(child.full_name, search)
    && (!group || child.groups.some(g => g.id === group)))

  return <>
    <PageHeader title={rosterTitle} subtitle="Feedbackul individual se păstrează separat de cel de la ședințe." />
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
            <Avatar name={child.full_name} kind="elev" size="lg" className="max-sm:hidden" />
            <div className="min-w-36 flex-1">
              <h2 className="font-semibold wrap-anywhere">{child.full_name}</h2>
              <div className="my-1 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                <Badge tone="brand">{gradeLabel(child.grade)}</Badge>
                {ageLabel(child.birth_date, today)}
              </div>
              {child.groups.map(g => <p key={g.id} className="text-sm wrap-anywhere text-slate-500">{g.name}</p>)}
            </div>
            <FeedbackButton child={child} groupId={null} disabled={false} />
            {results.data && <ChildScores rows={byChild.get(child.id) ?? []} />}
          </li>)}
        </ul>
      </Card>}
    {results.error && <ErrorBox message={results.error} onRetry={results.refetch} />}
  </>
}

function ChildScores({ rows }: { rows: SubmissionView[] }) {
  if (!rows.length) return <p className="basis-full text-sm text-slate-500">Nicio fișă atribuită încă.</p>
  return <details className="basis-full">
    <summary className="cursor-pointer [&>p]:mt-0 [&>p]:inline-flex"><ScoreSummary rows={rows} label="Fișe" /></summary>
    <SheetResults rows={rows} />
  </details>
}
