import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Avatar } from '../../components/Avatar'
import { AttendanceBadge, Badge, Button, Card, EmptyState, ErrorBox, Loading, PageHeader, SubscriptionBadge } from '../../components/ui'
import { isOwed } from '../../lib/attendance'
import { useQuery, type QueryState } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../lib/toast'
import { downloadChildReport } from './export'
import type { Attendance, Child, Feedback, Session, SubmissionView, SubscriptionView } from '../../lib/types'
import { AttemptHistory } from '../../components/AttemptHistory'
import { date, grades, linkStyle, remaining } from '../admin/admin'
import { SheetLink } from './SheetLink'

type Student = Pick<Child, 'id' | 'full_name' | 'grade'>
type Mark = Pick<Attendance, 'session_id' | 'status' | 'subscription_id'> & { sessions: Pick<Session, 'held_on' | 'topic'> | null }
type Note = Pick<Feedback, 'id' | 'body' | 'created_at'> & { profiles: { full_name: string } | null }

export default function Students() {
  const [selected, setSelected] = useState('')
  const { data, error, refetch } = useQuery(() => supabase.from('children')
    .select('id, full_name, grade').order('full_name').overrideTypes<Student[], { merge: false }>(), [])
  const student = data?.find(s => s.id === selected) ?? data?.[0]
  return <>
    <PageHeader title="Copiii mei" actions={student && <div className="flex flex-wrap items-center gap-4">
      <ExportButton student={student} />
      <Link className={linkStyle} to="/parinte/evenimente">Vezi invitațiile →</Link>
    </div>} />
    {error ? <ErrorBox message={error} onRetry={refetch} /> : !data ? <Loading /> :
      !student ? <EmptyState title="Nu ai copii asociați contului" /> : <>
        {data.length > 1 && <div className="mb-5 flex flex-wrap gap-3">
          {data.map(s => <button key={s.id} aria-pressed={student.id === s.id} onClick={() => setSelected(s.id)}
            className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left font-semibold hover:border-brand-500 aria-pressed:border-brand-600 aria-pressed:bg-brand-50 aria-pressed:text-brand-800">
            <Avatar name={s.full_name} kind="elev" />
            <span>{s.full_name}<span className="block text-xs font-normal">Clasa {grades[s.grade]}</span></span>
          </button>)}
        </div>}
        <StudentDetails key={student.id} student={student} />
      </>}
  </>
}

function ExportButton({ student }: { student: Student }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  async function download() {
    setBusy(true)
    try {
      await downloadChildReport(student)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Nu am putut genera fișierul Excel.')
    } finally {
      setBusy(false)
    }
  }
  return <Button variant="secondary" size="sm" loading={busy} onClick={download}
    title={'Prezențe, scoruri la fișe și plăți pentru ' + student.full_name}>
    Descarcă Excel
  </Button>
}

function Rows<T>({ query, children }: { query: QueryState<T[]>; children: (row: T) => ReactNode }) {
  if (query.error) return <ErrorBox message={query.error} onRetry={query.refetch} />
  if (!query.data) return <Loading />
  if (!query.data.length) return <p className="text-sm text-slate-500">Nicio înregistrare încă.</p>
  return <div className="divide-y divide-slate-100 [&>*]:py-3">{query.data.map(children)}</div>
}

/** Ședințele la care copilul a participat fără un abonament activ, încă neacoperite de o plată. */
function OwedNotice({ marks }: { marks: Mark[] | null }) {
  const owed = marks?.filter(isOwed) ?? []
  if (!owed.length) return null
  return <div role="status" className="mb-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200 ring-inset">
    <p className="font-semibold">
      {owed.length === 1 ? '1 ședință restantă' : owed.length + ' ședințe restante'}
    </p>
    <p className="mt-1">
      Copilul a participat la {owed.length === 1 ? 'o ședință care nu a fost achitată' : 'ședințe care nu au fost achitate'},
      deoarece nu există un abonament activ. {owed.length === 1 ? 'Aceasta va fi regularizată' : 'Acestea vor fi regularizate'} la
      plata următorului abonament.
    </p>
  </div>
}

function StudentDetails({ student }: { student: Student }) {
  const { id } = student
  const subscriptions = useQuery(() => supabase.from('v_subscriptions').select('*').eq('child_id', id)
    .order('start_date', { ascending: false }).overrideTypes<SubscriptionView[], { merge: false }>(), [id])
  const feedback = useQuery(() => supabase.from('feedback').select('id, body, created_at, profiles(full_name)')
    .eq('child_id', id).order('created_at', { ascending: false }).overrideTypes<Note[], { merge: false }>(), [id])
  const marks = useQuery(() => supabase.from('attendance').select('session_id, status, subscription_id, sessions(held_on, topic)')
    .eq('child_id', id).order('sessions(held_on)', { ascending: false }).overrideTypes<Mark[], { merge: false }>(), [id])
  const sheets = useQuery(async () => {
    const [results, links] = await Promise.all([
      supabase.from('v_submissions').select('*').eq('child_id', id).order('due_at')
        .overrideTypes<SubmissionView[], { merge: false }>(),
      supabase.from('submissions').select('id, token').eq('child_id', id)
        .overrideTypes<{ id: string; token: string }[], { merge: false }>(),
    ])
    const tokens = new Map(links.data?.map(s => [s.id, s.token]))
    return { data: results.data?.map(s => ({ ...s, token: tokens.get(s.id) })) ?? null, error: results.error ?? links.error }
  }, [id])
  return <div className="grid items-start gap-5 lg:grid-cols-2">
    <Card title={student.full_name} actions={<Badge tone="brand">Clasa {grades[student.grade]}</Badge>}>
      <OwedNotice marks={marks.data} />
      <h3 className="text-sm font-medium text-slate-500">Abonamente</h3>
      <Rows query={subscriptions}>{s => <div key={s.id}>
        <p className="text-xl font-bold text-brand-700">{remaining(s)}</p>
        <p className="my-2 text-sm">Din {date(s.start_date)}{s.end_date && ' până la ' + date(s.end_date)}</p>
        <div className="flex flex-wrap gap-1"><SubscriptionBadge status={s.status} paid={s.paid} />
          {s.paid && <Badge tone="green">Achitat</Badge>}</div>
      </div>}</Rows>
    </Card>
    <Card title="Feedback de la profesori">
      <Rows query={feedback}>{f => <div key={f.id}>
        <p className="mb-1 flex items-center gap-2 text-sm text-slate-500">
          <Avatar name={f.profiles?.full_name ?? 'Profesor'} kind="profesor" size="sm" />
          {f.profiles?.full_name ?? 'Profesor'} · {date(f.created_at)}
        </p>
        <p className="wrap-anywhere whitespace-pre-wrap">{f.body}</p>
      </div>}</Rows>
    </Card>
    <Card title="Fișe primite">
      <Rows query={sheets}>{s => <div key={s.id}>
        <h3 className="font-semibold">{s.worksheet_title}</h3>
        <p className="my-1 text-sm">{s.due_at ? 'Termen: ' + new Date(s.due_at).toLocaleString('ro-RO') : 'Fără termen'}</p>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge tone="brand">{s.score != null ? 'Scor: ' + s.score + ' / ' + s.max_score : s.started_at ? 'În lucru' : 'Neîncepută'}</Badge>
          {s.token && <SheetLink token={s.token} title={s.worksheet_title} childName={student.full_name} submitted={!!s.submitted_at && !s.allow_retry} />}
        </div>
        <AttemptHistory sheet={s} />
      </div>}</Rows>
    </Card>
    <Card title="Prezențe">
      <Rows query={marks}>{m => <div key={m.session_id} className="flex items-center justify-between gap-3">
        <div>{m.sessions ? date(m.sessions.held_on) : 'Ședință'}
          <p className="text-sm text-slate-500">{m.sessions?.topic}</p></div>
        <AttendanceBadge mark={m} />
      </div>}</Rows>
    </Card>
  </div>
}
