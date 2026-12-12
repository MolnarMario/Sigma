import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Avatar } from '../../components/Avatar'
import { Badge, Button, Card, EmptyState, ErrorBox, Loading, PageHeader, Table } from '../../components/ui'
import { useMutation, useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../lib/toast'
import type { Attendance, Child, Feedback, Group, Profile, Session } from '../../lib/types'
import { byGrade, date, grades, linkStyle, schedule } from './admin'
import { ChildEditor, ProfileEditor } from './Forms'
import Relations from './Relations'
import { SubscriptionList } from './Subscriptions'

type Details = Child & {
  child_parents: { parent_id: string }[]
  group_members: { groups: Group }[]
  attendance: (Attendance & { sessions: Session & { groups: { name: string } } })[]
  feedback: (Feedback & { profiles: { full_name: string } | null; groups: { name: string } | null })[]
}

export default function ChildDetails() {
  const { id } = useParams()
  return <ChildRecord key={id} id={id!} />
}

function ChildRecord({ id }: { id: string }) {
  const toast = useToast()
  const [dialog, setDialog] = useState<'child' | 'parent' | null>(null)
  const { data: child, error, refetch } = useQuery(() => supabase.from('children').select(`
    *, child_parents(parent_id), group_members(groups(*)),
    attendance(*, sessions(*, groups(name))), feedback(*, profiles(full_name), groups(name))
  `).eq('id', id).single<Details>(), [id])
  const parents = useQuery(() => supabase.from('profiles').select('*').eq('role', 'parinte')
    .order('full_name').overrideTypes<Profile[], { merge: false }>(), [])
  const groups = useQuery(() => supabase.from('groups').select('*').order('name')
    .overrideTypes<Group[], { merge: false }>(), [])
  const linkParent = useMutation((parent_id: string) => supabase.from('child_parents').insert({ child_id: id, parent_id }))
  if (error) return <ErrorBox message={error} onRetry={refetch} />
  if (!child) return <Loading />
  const close = () => setDialog(null)
  const linkedParents = parents.data?.filter(p => child.child_parents.some(cp => cp.parent_id === p.id)) ?? []

  return (
    <>
      <Link to="/admin/elevi" className={linkStyle + ' mb-3 inline-block text-sm'}>← Elevi și părinți</Link>
      <PageHeader title={child.full_name} subtitle={<>Clasa {grades[child.grade]} · {child.active ? 'Activ' : 'Inactiv'}</>}
        actions={<Button variant="secondary" onClick={() => setDialog('child')}>Editează elevul</Button>} />
      <div className="grid grid-cols-1 gap-5">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card title="Părinți" actions={<Button size="sm" variant="accent" onClick={() => setDialog('parent')}>+ Părinte nou</Button>}>
            {parents.error ? <ErrorBox message={parents.error} onRetry={parents.refetch} /> :
              !parents.data || linkParent.loading ? <Loading /> :
              <Relations label="Alege un părinte" relation={{ table: 'child_parents', child_id: id }} refresh={refetch}
                options={parents.data.map(p => ({ id: p.id, name: p.full_name + ' · ' + p.email }))}
                linked={linkedParents.map(p => ({ id: p.id, content: <div className="flex items-start gap-3">
                  <Avatar name={p.full_name} kind="parinte" />
                  <div className="min-w-0"><strong>{p.full_name}</strong><p className="text-slate-500">{p.email} · {p.phone}</p></div>
                </div> }))} />}
          </Card>
          <Card title="Grupe">
            {groups.error ? <ErrorBox message={groups.error} onRetry={groups.refetch} /> :
              !groups.data ? <Loading /> :
              <Relations label="Alege o grupă" relation={{ table: 'group_members', child_id: id }} refresh={refetch}
                options={byGrade(groups.data, child.grade).map(g => ({ id: g.id, name: g.name }))}
                linked={child.group_members.map(({ groups: g }) => ({ id: g.id, content: <>
                  <strong>{g.name}</strong><p className="text-slate-500">{schedule(g)}</p>
                </> }))} />}
          </Card>
        </div>
        <SubscriptionList childId={id} />
        <Card title="Istoricul prezențelor" padded={false}>
          <Table stackOnNarrow rows={child.attendance.toSorted((a, b) => b.sessions.held_on.localeCompare(a.sessions.held_on))}
            rowKey={a => a.session_id} empty={<EmptyState title="Nicio prezență înregistrată" />} columns={[
              { key: 'date', header: 'Data', render: a => date(a.sessions.held_on) },
              { key: 'group', header: 'Grupă', render: a => a.sessions.groups.name },
              { key: 'topic', header: 'Temă', render: a => a.sessions.topic ?? '—' },
              { key: 'status', header: 'Prezență', render: a => a.status === 'prezent'
                ? <Badge tone="green">Prezent</Badge> : <Badge tone="red">Absent</Badge> },
            ]} />
        </Card>
        <Card title="Feedback" padded={false}>
          {!child.feedback.length && <EmptyState title="Niciun feedback încă" />}
          <div className="divide-y divide-slate-100">
            {child.feedback.toSorted((a, b) => b.created_at.localeCompare(a.created_at)).map(f =>
              <article key={f.id} className="space-y-1 px-5 py-3 text-sm">
                <p className="text-slate-500">{[date(f.created_at), f.profiles?.full_name, f.groups?.name].filter(Boolean).join(' · ')}</p>
                <p className="wrap-anywhere whitespace-pre-wrap">{f.body}</p>
              </article>
            )}
          </div>
        </Card>
      </div>
      {dialog === 'child' && <ChildEditor child={child} onClose={close} onSaved={() => { close(); void refetch() }} />}
      {dialog === 'parent' && <ProfileEditor role="parinte" onClose={close} onSaved={async parentId => {
        close()
        const { error } = await linkParent.mutate(parentId)
        if (error) toast.error('Profil creat. Asociază părintele din listă. ' + error)
        await Promise.all([parents.refetch(), refetch()])
      }} />}
    </>
  )
}
