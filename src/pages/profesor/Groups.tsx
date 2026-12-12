import { Link, useParams } from 'react-router-dom'
import { Badge, Card, EmptyState, ErrorBox, Loading, PageHeader } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { AttendanceStatus, Child, Group, Session, SubmissionView } from '../../lib/types'
import AttendancePage from './AttendancePage'
import { bucharestNow, formatDay, nextLesson } from './schedule'
import { groupBy } from './scores'
import { ScoreSummary, SheetResults } from './ScoreSummary'

const primary = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700'
const link = 'inline-flex min-h-11 items-center text-sm font-medium text-brand-700 hover:underline'
const back = <Link to="/profesor" className={link}>← Grupele mele</Link>

type GroupRow = Group & { group_members: { children: Pick<Child, 'active'> | null }[] }

export function MyGroups() {
  const { profile } = useAuth()
  const groups = useQuery(() => supabase.from('groups').select('*, group_members(children(active))')
    .eq('teacher_id', profile!.id).order('name').overrideTypes<GroupRow[], { merge: false }>(), [profile!.id])
  if (groups.error) return <ErrorBox message={groups.error} onRetry={groups.refetch} />
  if (!groups.data) return <Loading />

  const now = bucharestNow()
  const rows = groups.data.map(group => ({
    group, next: group.active ? nextLesson(group, now) : null,
    count: group.group_members.filter(member => member.children?.active).length,
  })).sort((a, b) => (a.next?.sort ?? 'z').localeCompare(b.next?.sort ?? 'z'))

  return <>
    <PageHeader title="Grupele mele" subtitle={formatDay(now.day)} />
    {!rows.length && <EmptyState title="Nu ai grupe atribuite" description="Grupele apar aici după ce ți le atribuie administratorul." />}
    <div className="grid gap-5 lg:grid-cols-2">
      {rows.map(({ group, count, next }) =>
        <Card key={group.id} className="flex flex-col [&>div]:flex [&>div]:flex-1 [&>div]:flex-col">
          <div className="mb-3 flex items-center justify-between gap-2">
            <Badge tone={next?.today ? 'green' : 'brand'}>{group.active ? count === 1 ? '1 copil' : count + ' copii' : 'Grupă inactivă'}</Badge>
            <Link to={`/profesor/grupe/${group.id}`} className={link}>Istoric ședințe →</Link>
          </div>
          <h2 className="flex-1 text-lg font-semibold wrap-anywhere">{group.name}</h2>
          {group.active && <>
            <div className="my-4 rounded-xl bg-slate-50 p-3">
              <p className="text-xs font-medium text-slate-500">Următoarea ședință</p>
              <p className="mt-1 font-medium">{next?.label ?? 'Orar nestabilit'}</p>
            </div>
            <Link className={primary} to={`/profesor/grupe/${group.id}/prezenta`}>Prezența de azi</Link>
          </>}
        </Card>
      )}
    </div>
  </>
}

export function GroupPage({ attendance = false }: { attendance?: boolean }) {
  const { id } = useParams()
  const { profile } = useAuth()
  return <GroupDetails key={id + profile!.id} id={id!} teacher={profile!.id} attendance={attendance} />
}

function GroupDetails({ id, teacher, attendance }: { id: string; teacher: string; attendance: boolean }) {
  const group = useQuery(() => supabase.from('groups').select('*').eq('id', id).eq('teacher_id', teacher)
    .maybeSingle<Group>(), [id, teacher])
  if (group.error) return <>{back}<ErrorBox message={group.error} onRetry={group.refetch} /></>
  if (group.loading) return <Loading />
  if (!group.data || (attendance && !group.data.active)) return <EmptyState title="Grupa nu este disponibilă" action={back} />

  return <div className="mx-auto max-w-3xl">
    {back}
    <PageHeader title={group.data.name} subtitle={attendance ? 'Prezență · ' + formatDay(bucharestNow().day) : 'Istoricul ședințelor'}
      actions={attendance
        ? <Link className={link} to={`/profesor/grupe/${id}`}>Istoric ședințe →</Link>
        : group.data.active && <Link className={primary} to={`/profesor/grupe/${id}/prezenta`}>Prezența de azi</Link>} />
    {attendance ? <AttendancePage groupId={id} /> : <><GroupScores groupId={id} /><History groupId={id} /></>}
  </div>
}

/** Fișele atribuite acestei grupe: media grupei și rezultatele fiecărui copil. */
function GroupScores({ groupId }: { groupId: string }) {
  const results = useQuery(() => supabase.from('v_submissions').select('*').eq('group_id', groupId)
    .order('due_at', { ascending: false, nullsFirst: false }).order('worksheet_title')
    .overrideTypes<SubmissionView[], { merge: false }>(), [groupId])
  if (results.error) return <ErrorBox message={results.error} onRetry={results.refetch} />
  if (!results.data) return <Loading />
  if (!results.data.length) return null
  const children = [...groupBy(results.data, s => s.child_id).values()]
    .sort((a, b) => a[0].child_name.localeCompare(b[0].child_name, 'ro'))
  return <Card title="Rezultate la fișe" className="mb-6">
    <ScoreSummary rows={results.data} label="Grupa" />
    <ul className="mt-4 divide-y divide-slate-100">
      {children.map(rows => <li key={rows[0].child_id} className="py-2">
        <details>
          <summary className="cursor-pointer">
            <span className="font-medium wrap-anywhere">{rows[0].child_name}</span>
            <ScoreSummary rows={rows} label="Fișe" />
          </summary>
          <SheetResults rows={rows} />
        </details>
      </li>)}
    </ul>
  </Card>
}

type Lesson = Pick<Session, 'id' | 'held_on' | 'topic'> & {
  attendance: { child_id: string; status: AttendanceStatus; children: Pick<Child, 'full_name'> | null }[]
}

function History({ groupId }: { groupId: string }) {
  const lessons = useQuery(() => supabase.from('sessions')
    .select('id, held_on, topic, attendance(child_id, status, children(full_name))')
    .eq('group_id', groupId).order('held_on', { ascending: false }).overrideTypes<Lesson[], { merge: false }>(), [groupId])
  if (lessons.error) return <ErrorBox message={lessons.error} onRetry={lessons.refetch} />
  if (!lessons.data) return <Loading />
  if (!lessons.data.length) return <EmptyState title="Nicio ședință înregistrată" />
  return <div className="space-y-3">
    {lessons.data.map(lesson => {
      const present = lesson.attendance.filter(row => row.status === 'prezent').length
      return <details key={lesson.id} className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <summary className="cursor-pointer p-4 font-medium">
          {formatDay(lesson.held_on)}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="wrap-anywhere text-slate-600">{lesson.topic || 'Temă nespecificată'}</span>
            <Badge tone="brand">{present} din {lesson.attendance.length} prezenți</Badge>
          </div>
        </summary>
        {!lesson.attendance.length && <p className="p-4 text-sm">Nu există prezențe înregistrate.</p>}
        {lesson.attendance.map(row =>
          <div key={row.child_id} className="flex justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm">
            {row.children?.full_name ?? 'Copil indisponibil'}
            <Badge tone={row.status === 'prezent' ? 'green' : 'red'}>{row.status === 'prezent' ? 'Prezent' : 'Absent'}</Badge>
          </div>)}
      </details>
    })}
  </div>
}
