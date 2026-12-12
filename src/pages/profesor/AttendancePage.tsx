import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar } from '../../components/Avatar'
import { Badge, Button, Card, EmptyState, ErrorBox, Input, Loading, Modal } from '../../components/ui'
import { useMutation, useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { AttendanceStatus, Child, SubscriptionKind } from '../../lib/types'
import FeedbackButton from './FeedbackButton'
import { bucharestNow } from './schedule'

type Pupil = Pick<Child, 'id' | 'full_name'>
type Marks = Record<string, AttendanceStatus>
type Balance = { child_id: string; kind: SubscriptionKind | null; sessions_left: number | null }
type Today = { topic: string | null; attendance: { child_id: string; status: AttendanceStatus }[] }

async function loadRegister(groupId: string, day: string) {
  const [roster, session, balances] = await Promise.all([
    supabase.from('children').select('id, full_name, group_members!inner(group_id)')
      .eq('group_members.group_id', groupId).eq('active', true).order('full_name')
      .overrideTypes<Pupil[], { merge: false }>(),
    supabase.from('sessions').select('topic, attendance(child_id, status)').eq('group_id', groupId)
      .eq('held_on', day).maybeSingle().overrideTypes<Today, { merge: false }>(),
    supabase.rpc('teacher_balances', { p_group: groupId }),
  ])
  const error = roster.error ?? session.error ?? balances.error
  if (error) return { data: null, error }
  const marks: Marks = Object.fromEntries((session.data?.attendance ?? []).map(row => [row.child_id, row.status]))
  const byChild = new Map((balances.data as Balance[]).map(row => [row.child_id, row]))
  return { data: { pupils: roster.data ?? [], topic: session.data?.topic ?? '', marks, byChild }, error: null }
}

function Remaining({ balance }: { balance?: Balance }) {
  if (!balance?.kind) return <Badge tone="red">Fără abonament activ</Badge>
  if (balance.kind === 'perioada') return <Badge tone="blue">Pe perioadă</Badge>
  const count = balance.sessions_left ?? 0
  return <Badge tone={count <= 2 ? 'red' : 'gray'}>{count === 1 ? '1 ședință rămasă' : count + ' ședințe rămase'}</Badge>
}

export default function AttendancePage({ groupId }: { groupId: string }) {
  const [day] = useState(() => bucharestNow().day)
  const register = useQuery(() => loadRegister(groupId, day), [groupId, day])
  const [draft, setDraft] = useState<Marks>({})
  const [topic, setTopic] = useState<string>()
  const [saved, setSaved] = useState(false)
  const save = useMutation((marks: Marks, text: string) => supabase.rpc('save_attendance', {
    p_group: groupId, p_day: day, p_topic: text, p_marks: marks,
  }))

  if (register.error) return <ErrorBox message={register.error} onRetry={register.refetch} />
  if (!register.data) return <Loading />
  const { pupils, marks, byChild } = register.data
  if (!pupils.length) return <EmptyState title="Grupa nu are copii activi" />
  const current = { ...marks, ...draft }
  const text = topic ?? register.data.topic
  const present = pupils.filter(child => current[child.id] === 'prezent').length
  const absentees = pupils.filter(child => current[child.id] === 'absent')
  const absent = absentees.length
  const missing = pupils.length - present - absent
  const dirty = pupils.some(child => current[child.id] !== marks[child.id]) || text.trim() !== register.data.topic
  const busy = save.loading || register.loading

  async function submit() {
    const rows = Object.fromEntries(pupils.map(child => [child.id, current[child.id]]))
    const result = await save.mutate(rows, text.trim())
    if (result.error) return
    setSaved(true)
  }

  function editAttendance() {
    setSaved(false)
    setDraft({})
    setTopic(undefined)
    void register.refetch()
  }

  return <div className="space-y-4">
    <Card>
      <Input label="Tema ședinței (opțional)" placeholder="De exemplu, fracții ordinare"
        value={text} disabled={busy} onChange={event => setTopic(event.target.value)} />
    </Card>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold">Copii ({pupils.length})</h2>
      <Button variant="secondary" className="min-h-11" disabled={busy || present === pupils.length}
        onClick={() => setDraft(Object.fromEntries(pupils.map(child => [child.id, 'prezent'])))}>
        ✓ Toți prezenți
      </Button>
    </div>
    <Card padded={false}>
      <ul className="divide-y divide-slate-100">
        {pupils.map(child => <li key={child.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar name={child.full_name} kind="elev" />
              <div className="min-w-0">
                <p className="mb-1 font-medium wrap-anywhere">{child.full_name}</p>
                <Remaining balance={byChild.get(child.id)} />
              </div>
            </div>
            <FeedbackButton child={child} groupId={groupId} disabled={busy} />
          </div>
          <div role="group" aria-label={'Prezență pentru ' + child.full_name} className="grid grid-cols-2 gap-2 sm:w-56">
            {(['prezent', 'absent'] as const).map(status => {
              const selected = current[child.id] === status
              const positive = status === 'prezent'
              const color = selected ? positive ? 'bg-brand-600 text-white' : 'bg-red-600 text-white'
                : 'bg-white text-slate-600 ring-1 ring-slate-300 ring-inset hover:bg-slate-50'
              return <button key={status} type="button" disabled={busy} aria-pressed={selected}
                onClick={() => setDraft(prev => ({ ...prev, [child.id]: status }))}
                className={'min-h-12 rounded-lg text-sm font-semibold ' + color}>
                {selected && <span aria-hidden="true">{positive ? '✓ ' : '✕ '}</span>}
                {positive ? 'Prezent' : 'Absent'}
              </button>
            })}
          </div>
        </li>)}
      </ul>
    </Card>
    <div className="sticky bottom-0 space-y-3 rounded-t-2xl border border-slate-200 bg-white p-3 shadow-lg sm:bottom-3 sm:rounded-2xl">
      {save.error && <ErrorBox message={save.error} />}
      <div className="flex flex-col items-center justify-between gap-2 sm:flex-row">
        <p role="status" className="text-sm font-medium text-slate-600">
          {present} {present === 1 ? 'prezent' : 'prezenți'} · {absent} {absent === 1 ? 'absent' : 'absenți'}
          {missing > 0 && <span className="text-amber-800"> · De marcat {missing}</span>}
        </p>
        <Button size="lg" className="w-full sm:w-auto" disabled={missing > 0 || !dirty} loading={busy} onClick={submit}>
          {!dirty && !missing && !busy ? '✓ Prezență salvată' : 'Salvează prezența'}
        </Button>
      </div>
    </div>
    {saved && <SavedDialog present={present} absent={absentees} onEdit={editAttendance} />}
  </div>
}

const RETURN_SECONDS = 10

function SavedDialog({ present, absent, onEdit }: { present: number; absent: Pupil[]; onEdit: () => void }) {
  const navigate = useNavigate()
  const [seconds, setSeconds] = useState(RETURN_SECONDS)

  useEffect(() => {
    const countdown = window.setInterval(() => setSeconds(value => Math.max(0, value - 1)), 1000)
    const redirect = window.setTimeout(() => navigate('/profesor', { replace: true }), RETURN_SECONDS * 1000)
    return () => {
      window.clearInterval(countdown)
      window.clearTimeout(redirect)
    }
  }, [navigate])

  return <Modal open onClose={onEdit} title="Ședința de azi">
    <div className="text-center">
      <div aria-hidden="true" className="mx-auto grid size-16 place-items-center rounded-full bg-brand-50 text-4xl font-semibold text-brand-600">✓</div>
      <p role="status" className="mt-3 text-xl font-bold text-slate-900">Prezența a fost salvată cu succes!</p>
      <div className="my-4 grid grid-cols-2 gap-3">
        <p className="rounded-xl bg-brand-50 py-3 text-sm text-brand-700">
          <strong className="block text-2xl">{present}</strong>{present === 1 ? 'prezent' : 'prezenți'}
        </p>
        <p className={`rounded-xl py-3 text-sm ${absent.length ? 'bg-red-50 text-red-700' : 'bg-slate-50 text-slate-600'}`}>
          <strong className="block text-2xl">{absent.length}</strong>{absent.length === 1 ? 'absent' : 'absenți'}
        </p>
      </div>
      {absent.length > 0 && <p className="mb-3 max-h-20 overflow-y-auto text-sm font-medium wrap-anywhere">
        {absent.length === 1 ? 'A lipsit ' : 'Au lipsit '}{absent.map(child => child.full_name).join(', ')}.
      </p>}
      <p className="mb-4 text-sm text-slate-600">Ai bifat greșit? Poți modifica prezența și salva din nou.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button size="lg" variant="secondary" onClick={onEdit}>Modifică prezența</Button>
        <Button size="lg" onClick={() => navigate('/profesor', { replace: true })}>Grupele mele</Button>
      </div>
      <p className="mt-4 text-sm text-slate-600">
        Revii la „Grupele mele” în <strong className="tabular-nums">{seconds}</strong> {seconds === 1 ? 'secundă' : 'secunde'}.
      </p>
      <div aria-hidden="true" className="mt-2 h-1 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full bg-brand-500 motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-linear"
          style={{ width: `${seconds / RETURN_SECONDS * 100}%` }} />
      </div>
    </div>
  </Modal>
}
