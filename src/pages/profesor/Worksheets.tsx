import { previewAnswer } from '../../components/mathInput'
import MathKeyboard from '../../components/MathKeyboard'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Tex } from '../../components/Tex'
import { Button, Card, ErrorBox, Input, Loading, PageHeader, Select } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { useMutation, useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { SubmissionView, Worksheet, WorksheetItem } from '../../lib/types'
import { gradeOptions, grades, linkStyle } from '../admin/admin'
import { kinds } from './kinds'
import ItemEditor from './ItemEditor'

export default function Worksheets() {
  const { id } = useParams()
  const teacher = useAuth().profile!.id
  return id ? <Detail key={id} id={id} teacher={teacher} /> : <Library teacher={teacher} />
}

function Library({ teacher }: { teacher: string }) {
  const navigate = useNavigate()
  const sheets = useQuery<Worksheet[]>(() => supabase.from('worksheets').select('*').order('created_at', { ascending: false }), [])
  const create = useMutation<[string, string, number], { id: string }>((title: string, chapter: string, grade: number) =>
    supabase.from('worksheets').insert({ title, chapter, grade, author_id: teacher }).select('id').single())
  return <div className="space-y-5">
    <PageHeader title="Fișe interactive" />
    <Card title="Fișă nouă">
      <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={async e => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        const res = await create.mutate(String(form.get('title')).trim(), String(form.get('chapter')).trim(), Number(form.get('grade')))
        if (res.data) navigate('/profesor/fise/' + res.data.id)
      }}>
        <Input label="Titlu" name="title" required pattern=".*\S.*" />
        <Input label="Capitol" name="chapter" required pattern=".*\S.*" />
        <Select label="Clasa" name="grade">{gradeOptions.map(g => <option key={g.grade} value={g.grade}>{g.name}</option>)}</Select>
        <Button type="submit" loading={create.loading}>Creează fișa</Button>
      </form>
      {create.error && <ErrorBox message={create.error} />}
    </Card>
    {sheets.loading && <Loading />}
    {sheets.error && <ErrorBox message={sheets.error} onRetry={sheets.refetch} />}
    {sheets.data && ['Fișele mele', 'Biblioteca comună'].map((title, index) => {
      const rows = sheets.data!.filter(s => (s.author_id === teacher) === (index === 0))
      return <Card key={title} title={title}>
        {!rows.length && <p className="text-slate-500">Nicio fișă încă.</p>}
        {rows.map(s => <Link className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-3" key={s.id} to={'/profesor/fise/' + s.id}>
          <span className={linkStyle}>{s.title}</span><span>{s.chapter} {s.grade && '· Clasa ' + grades[s.grade]}</span>
        </Link>)}
      </Card>
    })}
  </div>
}

function Detail({ id, teacher }: { id: string; teacher: string }) {
  const sheet = useQuery<Worksheet>(() => supabase.from('worksheets').select('*').eq('id', id).single(), [id])
  const items = useQuery<WorksheetItem[]>(() => supabase.from('worksheet_items').select('*').eq('worksheet_id', id).order('position').order('id'), [id])
  const [editing, edit] = useState<WorksheetItem | 'new' | null>(null)
  const remove = useMutation((item: string) => supabase.from('worksheet_items').delete().eq('id', item))
  if (sheet.error) return <ErrorBox message={sheet.error} onRetry={sheet.refetch} />
  if (!sheet.data) return <Loading />
  const own = sheet.data.author_id === teacher
  return <div className="space-y-5">
    <Link className={linkStyle} to="/profesor/fise">← Toate fișele</Link>
    <PageHeader title={sheet.data.title} subtitle={[sheet.data.chapter, sheet.data.grade && 'Clasa ' + grades[sheet.data.grade]].filter(Boolean).join(' · ')} />
    {own && <MathKeyboard />}
    {sheet.data.description && <Tex>{sheet.data.description}</Tex>}
    {own && <p className="text-sm text-slate-500">Modificările se aplică și fișelor deja atribuite. Evită să modifici exercițiile după ce elevii au început rezolvarea.</p>}
    {items.error && <ErrorBox message={items.error} onRetry={items.refetch} />}
    {remove.error && <ErrorBox message={remove.error} />}
    {items.loading && <Loading />}
    {items.data?.map(item => <Card key={item.id} title={item.position + '. ' + kinds[item.kind]} actions={item.points + ' p'}>
      {editing && editing !== 'new' && editing.id === item.id ? <ItemEditor sheet={id} item={item} position={item.position} close={() => edit(null)} refresh={items.refetch} /> :
        <div className="space-y-3 overflow-x-auto">
          <Tex className="whitespace-pre-wrap">{item.prompt}</Tex>
          {item.options?.map((o, i) => <p key={i}>{('index' in item.answer && item.answer.index === i) || ('indices' in item.answer && item.answer.indices.includes(i)) ? '✓ ' : '○ '}<Tex>{o}</Tex></p>)}
          {'accepted' in item.answer && <p>Acceptate · {item.answer.accepted.map((a, i) => <Tex className="mr-3" key={i}>{previewAnswer(a)}</Tex>)}</p>}
          {'value' in item.answer && <p>Răspuns · {typeof item.answer.value === 'boolean' ? (item.answer.value ? 'Adevărat' : 'Fals') : item.answer.value + ' ± ' + (item.answer.tolerance ?? 0)}</p>}
          {item.hint && <p>Indiciu · <Tex>{item.hint}</Tex></p>}
          {item.solution && <p>Soluție · <Tex>{item.solution}</Tex></p>}
          {own && !editing && <div>
            <Button variant="secondary" onClick={() => edit(item)}>Editează</Button>
            <Button variant="ghost" disabled={remove.loading} onClick={async () => {
              if (confirm('Ștergi exercițiul din fișă?') && !(await remove.mutate(item.id)).error) await items.refetch()
            }}>Șterge</Button>
          </div>}
        </div>}
    </Card>)}
    {own && !editing && <Button onClick={() => edit('new')}>+ Adaugă exercițiu</Button>}
    {editing === 'new' && <Card title="Exercițiu nou">
      <ItemEditor sheet={id} position={(items.data?.at(-1)?.position ?? 0) + 1} close={() => edit(null)} refresh={items.refetch} />
    </Card>}
    {!!items.data?.length && <Assignments id={id} teacher={teacher} disabled={!!editing || items.loading} />}
  </div>
}

function Assignments({ id, teacher, disabled }: { id: string; teacher: string; disabled: boolean }) {
  const groups = useQuery(() => supabase.from('groups').select('id,name').eq('teacher_id', teacher).eq('active', true).order('name'), [teacher])
  const students = useQuery(() => supabase.from('children').select('id,full_name').eq('active', true).order('full_name'), [])
  const results = useQuery<SubmissionView[]>(() => supabase.from('v_submissions').select('*').eq('worksheet_id', id).order('child_name'), [id])
  const [filter, setFilter] = useState('')
  const [sent, setSent] = useState(false)
  const assign = useMutation((target: string, due: string) => {
    const [column, value] = target.split(':')
    return supabase.from('assignments').insert({ worksheet_id: id, assigned_by: teacher,
      [column]: value, due_at: due ? new Date(due).toISOString() : null })
  })
  const rows = results.data?.filter(s => !filter || (s.group_id ?? 'individual') === filter)
  return <>
    <Card title="Atribuie fișa">
      <form className="grid items-end gap-3 sm:grid-cols-3" onSubmit={async e => {
        e.preventDefault()
        setSent(false)
        const assignmentForm = e.currentTarget
        const form = new FormData(assignmentForm)
        const res = await assign.mutate(String(form.get('target')), String(form.get('due')))
        if (!res.error) {
          assignmentForm.reset()
          setSent(true)
          setFilter('')
          await results.refetch()
        }
      }}>
        <Select required name="target" label="Destinatar">
          <option value="">Alege grupa sau elevul</option>
          <optgroup label="Grupe">{groups.data?.map(g => <option key={g.id} value={'group_id:' + g.id}>{g.name}</option>)}</optgroup>
          <optgroup label="Elevi">{students.data?.map(s => <option key={s.id} value={'child_id:' + s.id}>{s.full_name}</option>)}</optgroup>
        </Select>
        <Input label="Termen (opțional)" name="due" type="datetime-local" />
        <Button type="submit" disabled={disabled} loading={assign.loading}>Atribuie</Button>
      </form>
      {sent && <p role="status" className="mt-3 text-emerald-700">Fișa a fost atribuită.</p>}
      {(groups.error || students.error || assign.error) && <ErrorBox message={groups.error || students.error || assign.error!} />}
    </Card>
    <Card title="Rezultate" actions={<Button variant="secondary" loading={results.loading} onClick={results.refetch}>Actualizează</Button>}>
      <Select label="Grupă" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="">Toate</option><option value="individual">Individual</option>
        {groups.data?.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
      </Select>
      {results.error && <ErrorBox message={results.error} />}
      <div className="overflow-x-auto">
        <table className="mt-4 w-full text-left text-sm">
          <thead><tr><th>Elev</th><th>Grupă</th><th>Termen</th><th>Scor</th></tr></thead>
          <tbody>{rows?.map(s => <tr key={s.id} className="border-t border-slate-100">
            <td className="py-3 pr-2">{s.child_name}</td>
            <td>{s.group_id ? groups.data?.find(g => g.id === s.group_id)?.name ?? '—' : 'Individual'}</td>
            <td>{s.due_at ? new Date(s.due_at).toLocaleString('ro-RO') : '—'}</td>
            <td>{s.submitted_at ? s.score + ' / ' + s.max_score : s.started_at ? 'În lucru' : 'Netrimisă'}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {rows?.length === 0 && <p className="mt-3">Nicio fișă atribuită.</p>}
    </Card>
  </>
}
