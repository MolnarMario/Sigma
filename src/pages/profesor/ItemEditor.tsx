import { lazy, Suspense, useState } from 'react'
import { kinds } from './kinds'
import { Tex } from '../../components/Tex'
import { Button, ErrorBox, Input, Loading, Select, Textarea } from '../../components/ui'
import { useMutation } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { AnswerKey, ItemKind, WorksheetItem } from '../../lib/types'

const MathField = lazy(() => import('../../components/MathField'))


function Mixed({ label, name, initial }: { label: string; name: string; initial?: string | null }) {
  const [value, set] = useState(initial ?? '')
  return <div>
    <Textarea required={name !== 'hint'} rows={2} name={name} label={label} value={value} onChange={e => set(e.target.value)} />
    {value && <Tex className="block overflow-x-auto py-2 whitespace-pre-wrap text-brand-700">{value}</Tex>}
  </div>
}

export default function ItemEditor({ sheet, item, position, close, refresh }: {
  sheet: string; item?: WorksheetItem; position: number; close: () => void; refresh: () => void
}) {
  const key = item?.answer
  const [kind, setKind] = useState<ItemKind>(item?.kind ?? 'numeric')
  const [accepted, setAccepted] = useState(key && 'accepted' in key ? key.accepted : [''])
  const [options, setOptions] = useState(item?.options?.join('\n') ?? '')
  const choices = options.split('\n').map(o => o.trim()).filter(Boolean)
  const [error, setError] = useState('')
  const save = useMutation((row: Omit<WorksheetItem, 'id'>) => item
    ? supabase.from('worksheet_items').update(row).eq('id', item.id)
    : supabase.from('worksheet_items').insert(row))

  return <form className="grid gap-4" onSubmit={async e => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const get = (name: string) => String(form.get(name) ?? '').trim()
    let answer: AnswerKey
    if (!get('prompt') || !get('solution')) return setError('Completează enunțul și soluția.')
    switch (kind) {
      case 'numeric':
        answer = { value: Number(get('value')), tolerance: Number(get('tolerance')) }
        break
      case 'grila':
        if (choices.length < 2) return setError('Adaugă cel puțin două variante.')
        answer = { index: Number(get('index')) }
        break
      case 'adevarat_fals':
        answer = { value: get('truth') === 'true' }
        break
      case 'completare':
        if (accepted.some(a => !a.trim() || a.includes('\\placeholder'))) return setError('Completează toate răspunsurile acceptate.')
        answer = { accepted: accepted.map(a => a.trim()) }
    }
    setError('')
    const res = await save.mutate({ worksheet_id: sheet, kind, answer, prompt: get('prompt'),
      options: kind === 'grila' ? choices : null, hint: get('hint') || null, solution: get('solution'),
      position: Number(get('position')), points: Number(get('points')) })
    if (!res.error) { close(); refresh() }
  }}>
    <Select label="Tip" value={kind} onChange={e => setKind(e.target.value as ItemKind)}>
      {Object.entries(kinds).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </Select>
    <p className="text-sm text-slate-500">Scrie formulele între $ și $, de exemplu $x^2$.</p>
    <Mixed name="prompt" label="Enunț" initial={item?.prompt} />
    {kind === 'numeric' && <div className="grid grid-cols-2 gap-3">
      <Input label="Valoare" name="value" type="number" step="any" required defaultValue={key && 'value' in key && typeof key.value === 'number' ? key.value : ''} />
      <Input label="Toleranță" name="tolerance" type="number" min="0" step="any" required defaultValue={key && 'tolerance' in key ? key.tolerance : 0} />
    </div>}
    {kind === 'adevarat_fals' && <Select label="Răspuns corect" name="truth" defaultValue={String(key && 'value' in key ? key.value : true)}>
      <option value="true">Adevărat</option><option value="false">Fals</option>
    </Select>}
    {kind === 'grila' && <>
      <Textarea label="Variante · una pe rând" required value={options} onChange={e => setOptions(e.target.value)} />
      <p>Bifează răspunsul corect</p>
      {choices.map((o, i) => <label key={i} className="flex items-center gap-2">
        <input required type="radio" name="index" value={i} defaultChecked={!!key && 'index' in key && key.index === i} />
        <Tex>{o}</Tex>
      </label>)}
    </>}
    {kind === 'completare' && <Suspense fallback={<Loading />}>
      <p>Răspunsuri acceptate · text, LaTeX sau tastatură matematică</p>
      {accepted.map((a, i) => <div key={i} className="min-w-0">
        <MathField value={a} change={v => setAccepted(accepted.map((x, j) => i === j ? v : x))} />
        {accepted.length > 1 && <Button variant="ghost" onClick={() => setAccepted(accepted.filter((_, j) => i !== j))}>Elimină varianta</Button>}
      </div>)}
      <Button variant="secondary" onClick={() => setAccepted([...accepted, ''])}>+ Alt răspuns</Button>
    </Suspense>}
    <Mixed name="hint" label="Indiciu (opțional)" initial={item?.hint} />
    <Mixed name="solution" label="Soluție" initial={item?.solution} />
    <div className="grid grid-cols-2 gap-3">
      <Input label="Punctaj" name="points" required type="number" min="0" max="9999.99" step="0.01" defaultValue={item?.points ?? 1} />
      <Input label="Ordine" name="position" required type="number" min="0" defaultValue={item?.position ?? position} />
    </div>
    {(error || save.error) && <ErrorBox message={error || save.error!} />}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" loading={save.loading}>Salvează exercițiul</Button>
      <Button variant="secondary" onClick={close}>Anulează</Button>
    </div>
  </form>
}
