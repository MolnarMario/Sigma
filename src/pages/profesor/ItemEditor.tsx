import { incompleteFormula } from '../../components/mathInput'
import { useState } from 'react'
import { kinds } from './kinds'
import { Tex } from '../../components/Tex'
import { Button, ErrorBox, Input, Select } from '../../components/ui'
import { useMutation } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { AnswerKey, ItemKind, WorksheetItem } from '../../lib/types'

import MathField from '../../components/MathField'

const MAX_OPTIONS = 5

function Mixed({ label, name, initial }: { label: string; name: string; initial?: string | null }) {
  const [value, set] = useState(initial ?? '')
  return <MathField name={name} label={label} value={value} change={set} />
}

export default function ItemEditor({ sheet, item, position, close, refresh }: {
  sheet: string; item?: WorksheetItem; position: number; close: () => void; refresh: () => void
}) {
  const key = item?.answer
  const [kind, setKind] = useState<ItemKind>(item?.kind ?? 'numeric')
  const [accepted, setAccepted] = useState(key && 'accepted' in key ? key.accepted : [''])
  const [multiple, setMultiple] = useState(!!key && 'indices' in key)
  const [options, setOptions] = useState(() => (item?.options ?? ['', '']).map((text, i) => ({
    text,
    correct: !!key && (('index' in key && key.index === i) || ('indices' in key && key.indices.includes(i))),
  })))
  const choices = options.map(o => o.text.trim())
  const correct = options.flatMap((o, i) => o.correct ? [i] : [])
  const [error, setError] = useState('')
  const save = useMutation((row: Omit<WorksheetItem, 'id'>) => item
    ? supabase.from('worksheet_items').update(row).eq('id', item.id)
    : supabase.from('worksheet_items').insert(row))

  return <form className="grid gap-4" onKeyDown={e => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.defaultPrevented) return
    if (e.target instanceof HTMLTextAreaElement || (e.target instanceof HTMLInputElement && ['number', 'text'].includes(e.target.type))) {
      e.preventDefault()
      e.target.blur()
    }
  }} onSubmit={async e => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const get = (name: string) => String(form.get(name) ?? '').trim()
    let answer: AnswerKey
    if (['prompt', 'hint', 'solution'].some(name => incompleteFormula(get(name)))) return setError('Completează formulele.')
    if (!get('prompt') || !get('solution')) return setError('Completează enunțul și soluția.')
    switch (kind) {
      case 'numeric':
        answer = { value: Number(get('value')), tolerance: Number(get('tolerance')) }
        break
      case 'grila':
        if (choices.length < 2 || choices.length > MAX_OPTIONS || choices.some(o => !o || incompleteFormula(o)))
          return setError('Completează între 2 și 5 variante de răspuns.')
        if (new Set(choices).size !== choices.length) return setError('Variantele trebuie să fie diferite.')
        if (multiple ? correct.length < 2 : correct.length !== 1)
          return setError(multiple ? 'Bifează cel puțin două variante corecte.' : 'Selectează varianta corectă.')
        answer = multiple ? { indices: correct } : { index: correct[0] }
        break
      case 'adevarat_fals':
        answer = { value: get('truth') === 'true' }
        break
      case 'completare':
        if (accepted.length > MAX_OPTIONS) return setError('Poți salva cel mult 5 răspunsuri acceptate.')
        if (accepted.some(a => !a.trim() || incompleteFormula(a))) return setError('Completează toate răspunsurile acceptate.')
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
    <Mixed label="Enunț" name="prompt" initial={item?.prompt} />
    {kind === 'numeric' && <div className="grid grid-cols-2 gap-3">
      <Input label="Valoare" name="value" type="number" step="any" required defaultValue={key && 'value' in key && typeof key.value === 'number' ? key.value : ''} />
      <Input label="Toleranță" name="tolerance" type="number" min="0" step="any" required defaultValue={key && 'tolerance' in key ? key.tolerance : 0} />
    </div>}
    {kind === 'adevarat_fals' && <Select label="Răspuns corect" name="truth" defaultValue={String(key && 'value' in key ? key.value : true)}>
      <option value="true">Adevărat</option><option value="false">Fals</option>
    </Select>}
    {kind === 'grila' && <>
      <Select label="Răspunsuri corecte" value={multiple ? 'multiple' : 'single'} onChange={e => {
        const multi = e.target.value === 'multiple'
        setMultiple(multi)
        if (!multi && correct.length > 1) setOptions(options.map(o => ({ ...o, correct: false })))
        setError('')
      }}>
        <option value="single">O singură variantă corectă</option>
        <option value="multiple">Mai multe variante corecte</option>
      </Select>
      <fieldset className="min-w-0 space-y-3">
        <legend className="font-medium">Variante de răspuns · {options.length}/{MAX_OPTIONS}</legend>
        <p className="text-sm text-slate-500">{multiple ? 'Bifează toate variantele corecte, cel puțin două.' : 'Marchează o singură variantă corectă.'}</p>
        {options.map((option, i) => <div key={i} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
          <input type={multiple ? 'checkbox' : 'radio'} name="correct" checked={option.correct}
            className="size-5 accent-brand-600" aria-label={'Varianta ' + (i + 1) + ' corectă'}
            onChange={e => setOptions(options.map((o, j) => ({
              ...o, correct: i === j ? e.target.checked : multiple && o.correct,
            })))} />
          <Input data-math-input="mixed" required aria-label={'Varianta ' + (i + 1)} placeholder={'Varianta ' + (i + 1)} value={option.text}
            onChange={e => setOptions(options.map((o, j) => i === j ? { ...o, text: e.target.value } : o))} />
          <Button size="sm" variant="ghost" disabled={options.length <= 2} aria-label={'Elimină varianta ' + (i + 1)}
            onClick={() => setOptions(options.filter((_, j) => i !== j))}>✕</Button>
          {option.text.includes('$') && <Tex className="col-start-2 overflow-x-auto text-brand-700">{option.text}</Tex>}
        </div>)}
        <Button variant="secondary" disabled={options.length >= MAX_OPTIONS}
          onClick={() => setOptions([...options, { text: '', correct: false }])}>+ Adaugă variantă</Button>
      </fieldset>
    </>}
    {kind === 'completare' && <>
      <p>Răspunsuri acceptate · {accepted.length}/{MAX_OPTIONS}</p>
      {accepted.map((a, i) => <div key={i} className="min-w-0">
        <MathField value={a} change={v => setAccepted(accepted.map((x, j) => i === j ? v : x))} />
        {accepted.length > 1 && <Button variant="ghost" onClick={() => setAccepted(accepted.filter((_, j) => i !== j))}>Elimină varianta</Button>}
      </div>)}
      <Button variant="secondary" disabled={accepted.length >= MAX_OPTIONS} onClick={() => setAccepted([...accepted, ''])}>+ Alt răspuns</Button>
    </>}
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
