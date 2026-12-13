import { previewAnswer } from '../../components/mathInput'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Tex } from '../../components/Tex'
import { Badge, Button, Card, ErrorBox, Input, Loading, PageHeader, Select, Textarea } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { useMutation, useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { ItemVariant, SubmissionView, Worksheet, WorksheetItem } from '../../lib/types'
import { AttemptHistory } from '../../components/AttemptHistory'
import { gradeOptions, grades, linkStyle } from '../admin/admin'
import { kinds } from './kinds'
import ItemEditor from './ItemEditor'
import MathKeyboard from '../../components/MathKeyboard'
import { ScoreSummary } from './ScoreSummary'

export default function Worksheets() {
  const { id } = useParams()
  const teacher = useAuth().profile!.id
  return id ? <Detail key={id} id={id} teacher={teacher} /> : <Library teacher={teacher} />
}

type Tree = Map<string, Map<string, Map<string, Worksheet[]>>>
const gradeLabel = (grade: number | null) => grade == null ? 'Fără clasă' : grade === 0 ? 'Clasa pregătitoare' : 'Clasa a ' + grades[grade] + '-a'
const NONE = '—'

/** clasă → capitol → subcapitol → fișe, în ordinea claselor și alfabetic în rest. */
function tree(sheets: Worksheet[]): Tree {
  const out: Tree = new Map()
  const sorted = [...sheets].sort((a, b) => (a.grade ?? 99) - (b.grade ?? 99)
    || (a.chapter ?? '').localeCompare(b.chapter ?? '', 'ro') || (a.subchapter ?? '').localeCompare(b.subchapter ?? '', 'ro')
    || a.title.localeCompare(b.title, 'ro', { numeric: true }))
  for (const s of sorted) {
    const g = gradeLabel(s.grade), c = s.chapter?.trim() || NONE, sub = s.subchapter?.trim() || NONE
    if (!out.has(g)) out.set(g, new Map())
    const chapters = out.get(g)!
    if (!chapters.has(c)) chapters.set(c, new Map())
    const subs = chapters.get(c)!
    if (!subs.has(sub)) subs.set(sub, [])
    subs.get(sub)!.push(s)
  }
  return out
}

/** Titlu, capitol, subcapitol și clasă: aceleași câmpuri la creare și la editare. */
function SheetFields({ sheet, all }: { sheet?: Worksheet; all: Worksheet[] }) {
  const unique = (values: (string | null)[]) => [...new Set(values.map(v => v?.trim()).filter(Boolean))].sort((a, b) => a!.localeCompare(b!, 'ro'))
  return <>
    <Input label="Titlu" name="title" required pattern=".*\S.*" defaultValue={sheet?.title} placeholder="Fișa 1" />
    <Select label="Clasa" name="grade" defaultValue={sheet?.grade ?? undefined}>{gradeOptions.map(g => <option key={g.grade} value={g.grade}>{gradeLabel(g.grade)}</option>)}</Select>
    <Input label="Capitol" name="chapter" required pattern=".*\S.*" list="sheet-chapters" defaultValue={sheet?.chapter ?? ''} placeholder="Probleme de matematică" />
    <Input label="Subcapitol (opțional)" name="subchapter" list="sheet-subchapters" defaultValue={sheet?.subchapter ?? ''} placeholder="Metoda figurativă" />
    <datalist id="sheet-chapters">{unique(all.map(s => s.chapter)).map(c => <option key={c} value={c!} />)}</datalist>
    <datalist id="sheet-subchapters">{unique(all.map(s => s.subchapter)).map(c => <option key={c} value={c!} />)}</datalist>
  </>
}

const sheetRow = (form: FormData) => {
  const text = (name: string) => String(form.get(name) ?? '').trim()
  return { title: text('title'), chapter: text('chapter'), subchapter: text('subchapter') || null, grade: Number(form.get('grade')) }
}

function Library({ teacher }: { teacher: string }) {
  const navigate = useNavigate()
  const sheets = useQuery<Worksheet[]>(() => supabase.from('worksheets').select('*').order('created_at', { ascending: false }), [])
  const [scope, setScope] = useState<'mine' | 'all'>('mine')
  const [grade, setGrade] = useState('')
  const create = useMutation<[ReturnType<typeof sheetRow>], { id: string }>((row: ReturnType<typeof sheetRow>) =>
    supabase.from('worksheets').insert({ ...row, author_id: teacher }).select('id').single())
  const visible = sheets.data?.filter(s => (scope === 'all' || s.author_id === teacher) && (grade === '' || String(s.grade) === grade))
  return <div className="space-y-5">
    <PageHeader title="Fișe interactive" />
    <Card title="Fișă nouă">
      <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={async e => {
        e.preventDefault()
        const res = await create.mutate(sheetRow(new FormData(e.currentTarget)))
        if (res.data) navigate('/profesor/fise/' + res.data.id)
      }}>
        <SheetFields all={sheets.data ?? []} />
        <Button type="submit" loading={create.loading}>Creează fișa</Button>
      </form>
      {create.error && <ErrorBox message={create.error} />}
    </Card>
    {sheets.loading && <Loading />}
    {sheets.error && <ErrorBox message={sheets.error} onRetry={sheets.refetch} />}
    {visible && <Card title="Biblioteca de fișe" actions={<div className="flex flex-wrap gap-2">
      <Button size="sm" variant={scope === 'mine' ? 'primary' : 'secondary'} aria-pressed={scope === 'mine'} onClick={() => setScope('mine')}>Fișele mele</Button>
      <Button size="sm" variant={scope === 'all' ? 'primary' : 'secondary'} aria-pressed={scope === 'all'} onClick={() => setScope('all')}>Toată biblioteca</Button>
    </div>}>
      <Select label="Clasa" value={grade} onChange={e => setGrade(e.target.value)}>
        <option value="">Toate clasele</option>
        {gradeOptions.map(g => <option key={g.grade} value={g.grade}>{gradeLabel(g.grade)}</option>)}
      </Select>
      {!visible.length && <p className="mt-4 text-slate-500">{scope === 'mine' ? 'Nu ai încă fișe aici. Creează una sau duplică o fișă din toată biblioteca.' : 'Nicio fișă încă.'}</p>}
      <div className="mt-4 space-y-3">
        {[...tree(visible)].map(([g, chapters]) => <details key={g} open className="rounded-lg border border-slate-200 p-3">
          <summary className="cursor-pointer font-semibold">{g}</summary>
          {[...chapters].map(([c, subs]) => <details key={c} open className="mt-2 ml-3">
            <summary className="cursor-pointer font-medium">{c}</summary>
            {[...subs].map(([sub, list]) => <div key={sub} className="mt-1 ml-4">
              {sub !== NONE && <p className="text-sm font-medium text-slate-500">{sub}</p>}
              {list.map(s => <Link key={s.id} to={'/profesor/fise/' + s.id}
                className="flex flex-wrap justify-between gap-2 border-b border-slate-100 py-2">
                <span className={linkStyle}>{s.title}</span>
                {s.author_id !== teacher && <span className="text-sm text-slate-500">alt profesor</span>}
              </Link>)}
            </div>)}
          </details>)}
        </details>)}
      </div>
    </Card>}
  </div>
}

function Detail({ id, teacher }: { id: string; teacher: string }) {
  const sheet = useQuery<Worksheet>(() => supabase.from('worksheets').select('*').eq('id', id).single(), [id])
  const items = useQuery<WorksheetItem[]>(() => supabase.from('worksheet_items').select('*').eq('worksheet_id', id).order('position').order('id'), [id])
  const [editing, edit] = useState<WorksheetItem | 'new' | null>(null)
  const remove = useMutation((item: string) => supabase.from('worksheet_items').delete().eq('id', item))
  const navigate = useNavigate()
  const [details, setDetails] = useState(false)
  const duplicate = useMutation<[], string>(() => supabase.rpc('duplicate_worksheet', { p_id: id }))
  const update = useMutation((row: ReturnType<typeof sheetRow> & { description: string | null }) =>
    supabase.from('worksheets').update(row).eq('id', id))
  const library = useQuery<Worksheet[]>(() => supabase.from('worksheets').select('*'), [])
  if (sheet.error) return <ErrorBox message={sheet.error} onRetry={sheet.refetch} />
  if (!sheet.data) return <Loading />
  const own = sheet.data.author_id === teacher
  return <div className="space-y-5">
    {/* tastatura matematică apare doar cât timp se scrie conținutul fișei */}
    {(editing || details) && <MathKeyboard />}
    <Link className={linkStyle} to="/profesor/fise">← Toate fișele</Link>
    <PageHeader title={sheet.data.title}
      subtitle={[gradeLabel(sheet.data.grade), sheet.data.chapter, sheet.data.subchapter].filter(Boolean).join(' · ')}
      actions={<div className="flex flex-wrap gap-2">
        {own && !details && <Button variant="secondary" onClick={() => setDetails(true)}>Editează detaliile</Button>}
        <Button variant="secondary" loading={duplicate.loading} onClick={async () => {
          const res = await duplicate.mutate()
          if (res.data) navigate('/profesor/fise/' + res.data)
        }}>Duplică</Button>
      </div>} />
    {duplicate.error && <ErrorBox message={duplicate.error} />}
    {!own && <p className="text-sm text-slate-500">Fișa e a altui profesor. O poți atribui așa cum e sau o poți duplica, ca să o modifici.</p>}
    {details && <Card title="Detaliile fișei">
      <form className="grid items-end gap-3 sm:grid-cols-2" onSubmit={async e => {
        e.preventDefault()
        const form = new FormData(e.currentTarget)
        const res = await update.mutate({ ...sheetRow(form), description: String(form.get('description') ?? '').trim() || null })
        if (!res.error) { setDetails(false); await sheet.refetch(); await library.refetch() }
      }}>
        <SheetFields sheet={sheet.data} all={library.data ?? []} />
        <Textarea className="sm:col-span-2" label="Descriere (opțional)" name="description" defaultValue={sheet.data.description ?? ''} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={update.loading}>Salvează</Button>
          <Button variant="secondary" onClick={() => setDetails(false)}>Anulează</Button>
        </div>
      </form>
      {update.error && <ErrorBox message={update.error} />}
    </Card>}
    {sheet.data.description && <Tex>{sheet.data.description}</Tex>}
    {own && <p className="text-sm text-slate-500">Modificările se aplică și fișelor deja atribuite. Evită să modifici exercițiile după ce elevii au început rezolvarea.</p>}
    {items.error && <ErrorBox message={items.error} onRetry={items.refetch} />}
    {remove.error && <ErrorBox message={remove.error} />}
    {items.loading && <Loading />}
    {items.data?.map(item => <Card key={item.id} title={item.position + '. ' + kinds[item.kind]} actions={item.points + ' p'}>
      {editing && editing !== 'new' && editing.id === item.id ? <ItemEditor sheet={id} item={item} position={item.position} close={() => edit(null)} refresh={items.refetch} /> :
        <div className="space-y-3 overflow-x-auto">
          <Tex className="whitespace-pre-wrap">{item.prompt}</Tex>
          {item.template && <Samples item={item} />}
          {item.options?.map((o, i) => <p key={i}>{('index' in item.answer && item.answer.index === i) || ('indices' in item.answer && item.answer.indices.includes(i)) ? '✓ ' : '○ '}<Tex>{o}</Tex></p>)}
          {'accepted' in item.answer && <p>Acceptate · {item.answer.accepted.map((a, i) => <Tex className="mr-3" key={i}>{previewAnswer(a)}</Tex>)}</p>}
          {'value' in item.answer && !item.template && <p>Răspuns · {typeof item.answer.value === 'boolean' ? (item.answer.value ? 'Adevărat' : 'Fals') : item.answer.value + ' ± ' + (item.answer.tolerance ?? 0)}</p>}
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
    {!!items.data?.length && <Assignments id={id} teacher={teacher} disabled={!!editing || items.loading}
      templated={items.data.some(i => i.template)} />}
  </div>
}

/** Exercițiu cu valori generate: formula și câteva variante, așa cum le văd elevii. */
function Samples({ item }: { item: WorksheetItem }) {
  const variants = useQuery(() => supabase.from('item_variants').select('*')
    .eq('item_id', item.id).order('idx').limit(3).overrideTypes<ItemVariant[], { merge: false }>(), [item.id, JSON.stringify(item)])
  const t = item.template!
  return <div className="space-y-1 rounded-lg bg-brand-50/50 p-3 text-sm">
    <p><Badge tone="brand">Valori generate</Badge> {t.vars.map(v => `${v.name} ∈ [${v.min}, ${v.max}]`).join(' · ')}</p>
    {t.derived.trim() && <p>Calculat · <code>{t.derived.trim().replace(/\n/g, '; ')}</code></p>}
    {t.conditions.trim() && <p>Condiții · <code>{t.conditions.trim().replace(/\n/g, '; ')}</code></p>}
    <p>Răspuns · <code>{t.answer}</code></p>
    {variants.error && <ErrorBox message={variants.error} />}
    {variants.data?.map(v => <p key={v.idx} className="overflow-x-auto text-slate-600">
      Ex.: <Tex>{v.prompt}</Tex> <span className="text-emerald-700">→ {'value' in v.answer ? String(v.answer.value).replace('.', ',') : ''}</span>
    </p>)}
  </div>
}

function Assignments({ id, teacher, disabled, templated }: { id: string; teacher: string; disabled: boolean; templated: boolean }) {
  const groups = useQuery(() => supabase.from('groups').select('id,name').eq('teacher_id', teacher).eq('active', true).order('name'), [teacher])
  const students = useQuery(() => supabase.from('children').select('id,full_name').eq('active', true).order('full_name'), [])
  const results = useQuery<SubmissionView[]>(() => supabase.from('v_submissions').select('*').eq('worksheet_id', id).order('child_name'), [id])
  const [filter, setFilter] = useState('')
  const [sent, setSent] = useState(false)
  const assign = useMutation((target: string, due: string, same: boolean, retry: boolean) => {
    const [column, value] = target.split(':')
    return supabase.from('assignments').insert({ worksheet_id: id, assigned_by: teacher,
      [column]: value, due_at: due ? new Date(due).toISOString() : null, same_variant: same, allow_retry: retry })
  })
  const rows = results.data?.filter(s => !filter || (s.group_id ?? 'individual') === filter)
  return <>
    <Card title="Atribuie fișa">
      <form className="grid items-end gap-3 sm:grid-cols-3" onSubmit={async e => {
        e.preventDefault()
        setSent(false)
        const assignmentForm = e.currentTarget
        const form = new FormData(assignmentForm)
        const res = await assign.mutate(String(form.get('target')), String(form.get('due')), form.get('same') === 'on', form.get('retry') === 'multiple')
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
        <Select name="retry" label="Completări permise" defaultValue="once">
          <option value="once">O singură dată</option>
          <option value="multiple">De mai multe ori</option>
        </Select>
        <div className="grid gap-2 sm:col-span-3">
          {templated && <label className="flex items-center gap-2"><input type="checkbox" name="same" />
            Toți elevii primesc aceleași valori (altfel, fiecare elev primește alte numere)</label>}
          <p className="text-sm text-slate-600">La completări multiple, profesorul și părintele văd istoricul scorurilor. Elevul vede doar scorul final, fără soluții sau indicii.</p>
          <Button className="justify-self-end" type="submit" disabled={disabled} loading={assign.loading}>Atribuie</Button>
        </div>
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
      {rows && rows.length > 0 && <ScoreSummary rows={rows} />}
      <div className="overflow-x-auto">
        <table className="mt-4 w-full text-left text-sm">
          <thead><tr><th>Elev</th><th>Grupă</th><th>Termen</th><th>Scor</th></tr></thead>
          <tbody>{rows?.map(s => <tr key={s.id} className="border-t border-slate-100">
            <td className="py-3 pr-2">{s.child_name}</td>
            <td>{s.group_id ? groups.data?.find(g => g.id === s.group_id)?.name ?? '—' : 'Individual'}</td>
            <td>{s.due_at ? new Date(s.due_at).toLocaleString('ro-RO') : '—'}</td>
            <td>{s.submitted_at ? s.score + ' / ' + s.max_score : s.started_at ? 'În lucru' : 'Netrimisă'}
              <AttemptHistory sheet={s} /></td>
          </tr>)}</tbody>
        </table>
      </div>
      {rows?.length === 0 && <p className="mt-3">Nicio fișă atribuită.</p>}
    </Card>
  </>
}
