import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Button, Card, EmptyState, ErrorBox, Input, Loading, PageHeader, Select } from '../../components/ui'
import { useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { Child, Group, Profile } from '../../lib/types'
import { days, grades, linkStyle, schedule, value } from './admin'
import { Editor, type EditorProps, GradeSelect } from './Forms'
import Relations from './Relations'

type GroupRow = Group & { group_members: { child_id: string }[] }

export default function Groups() {
  const [dialog, setDialog] = useState<Group | 'new' | null>(null)
  const { hash } = useLocation()
  const groups = useQuery(() => supabase.from('groups').select('*, group_members(child_id)').order('name')
    .overrideTypes<GroupRow[], { merge: false }>(), [])
  const teachers = useQuery(() => supabase.from('profiles').select('*').eq('role', 'profesor')
    .order('full_name').overrideTypes<Profile[], { merge: false }>(), [])
  const children = useQuery(() => supabase.from('children').select('*').order('full_name')
    .overrideTypes<Child[], { merge: false }>(), [])
  const ready = !!(groups.data && teachers.data && children.data)
  useEffect(() => {
    if (ready && hash) document.getElementById(hash.slice(1))?.scrollIntoView()
  }, [ready, hash])

  const failed = [groups, teachers, children].find(q => q.error)
  if (failed) return <ErrorBox message={failed.error!} onRetry={failed.refetch} />
  if (!groups.data || !teachers.data || !children.data) return <Loading />
  const options = children.data.map(c => ({ id: c.id, name: c.full_name + ' · ' + grades[c.grade] + (c.active ? '' : ' (inactiv)') }))
  return (
    <>
      <PageHeader title="Grupe" actions={<Button onClick={() => setDialog('new')}>+ Grupă nouă</Button>} />
      {!groups.data.length && <EmptyState title="Nicio grupă încă" />}
      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        {groups.data.map(group => {
          const members = children.data!.filter(c => group.group_members.some(m => m.child_id === c.id))
          const teacher = teachers.data!.find(p => p.id === group.teacher_id)
          return (
            <div key={group.id} id={group.id} className="scroll-mt-28 rounded-2xl target:ring-2 target:ring-brand-500">
              <Card title={group.name} actions={
                <Button size="sm" variant="secondary" onClick={() => setDialog(group)}>Editează</Button>
              }>
                <p className="text-sm font-medium">{teacher?.full_name ?? 'Fără profesor'} · {group.grade == null ? 'Clase mixte' : 'Clasa ' + grades[group.grade]}</p>
                <p className="mt-1 text-sm text-slate-500">{schedule(group)}</p>
                <h3 className="mt-4 mb-2 border-t border-slate-100 pt-4 text-sm font-semibold">Elevi ({members.length})</h3>
                <Relations label="Alege un elev" relation={{ table: 'group_members', group_id: group.id }}
                  options={options} refresh={groups.refetch}
                  linked={members.map(c => ({ id: c.id, content:
                    <Link className={linkStyle} to={'/admin/elevi/' + c.id}>{c.full_name}{!c.active && ' (inactiv)'}</Link>,
                  }))} />
              </Card>
            </div>
          )
        })}
      </div>
      {dialog && <GroupEditor group={dialog === 'new' ? undefined : dialog} teachers={teachers.data}
        onClose={() => setDialog(null)} onSaved={() => { setDialog(null); void groups.refetch() }} />}
    </>
  )
}

function GroupEditor({ group, teachers, ...props }: EditorProps & { group?: Group; teachers: Profile[] }) {
  return (
    <Editor {...props} title={group ? 'Editează grupa' : 'Grupă nouă'} success="Grupă salvată" save={form => {
      const start_time = value(form, 'start')
      const end_time = value(form, 'end')
      if (end_time <= start_time) throw new Error('Ora de sfârșit trebuie să fie după ora de început.')
      const weekdays = form.getAll('day').map(Number)
      if (!weekdays.length) throw new Error('Alege cel puțin o zi.')
      const row = {
        name: value(form, 'name'), grade: value(form, 'grade') === '' ? null : Number(form.get('grade')),
        teacher_id: value(form, 'teacher') || null, weekdays, start_time, end_time,
      }
      const table = supabase.from('groups')
      return (group ? table.update(row).eq('id', group.id) : table.insert(row)).select('id').single()
    }}>
      <Input name="name" label="Numele grupei" defaultValue={group?.name} required pattern=".*\S.*"
        placeholder="Clasa a V-a – grupa 1" />
      <GradeSelect grade={group?.grade} empty="Clase mixte" forGroup />
      <Select label="Profesor" name="teacher" defaultValue={group?.teacher_id ?? ''}>
        <option value="">Fără profesor</option>
        {teachers.map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
      </Select>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Zile de curs</legend>
        <div className="flex flex-wrap gap-2">
          {days.map((day, i) =>
            <label key={day} className="cursor-pointer rounded-lg border border-slate-200 px-2.5 py-2 text-sm has-checked:border-brand-600 has-checked:bg-brand-50 has-focus-visible:ring-2">
              <input type="checkbox" className="sr-only" name="day" value={i + 1} defaultChecked={group?.weekdays.includes(i + 1)} />
              {day}
            </label>
          )}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <Input label="Ora de început" name="start" type="time" defaultValue={group?.start_time?.slice(0, 5)} required />
        <Input label="Ora de sfârșit" name="end" type="time" defaultValue={group?.end_time?.slice(0, 5)} required />
      </div>
    </Editor>
  )
}
