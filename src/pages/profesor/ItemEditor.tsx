import { incompleteFormula } from '../../components/mathInput'
import { useRef, useState } from 'react'
import { kinds } from './kinds'
import { Tex } from '../../components/Tex'
import { Button, ErrorBox, Input, Select, Textarea } from '../../components/ui'
import { useMutation } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { AnswerKey, ItemKind, WorksheetItem } from '../../lib/types'
import { generate, hasPlaceholders, TemplateError, type Template, type TemplateVar, type Variant } from '../../lib/template'

import MathField from '../../components/MathField'

const MAX_OPTIONS = 5

function Mixed({ label, name, initial, placeholder }: { label: string; name: string; initial?: string | null; placeholder?: string }) {
  const [value, set] = useState(initial ?? '')
  return <MathField name={name} label={label} value={value} change={set} placeholder={placeholder} />
}

const blankVar = (name: string): TemplateVar => ({ name, min: 10, max: 100, step: 1 })
const emptyTemplate = (): Template => ({ vars: [blankVar('a'), blankVar('b')], derived: '', conditions: 'a >= b', answer: 'a - b' })

/** Variabilele, valorile calculate, condițiile și formula răspunsului unui exercițiu cu valori generate. */
function TemplateFields({ template, change }: { template: Template; change: (t: Template) => void }) {
  const setVar = (i: number, patch: Partial<TemplateVar>) =>
    change({ ...template, vars: template.vars.map((v, j) => i === j ? { ...v, ...patch } : v) })
  const free = 'abcdefghkmnpqrstuvwxyz'.split('').find(n => !template.vars.some(v => v.name === n)) ?? 'v'
  return <div className="grid min-w-0 gap-3 rounded-lg border border-brand-100 bg-brand-50/40 p-3">
    <p className="text-sm text-slate-600">În enunț, indiciu și soluție scrie <code>[[a]]</code> unde vrei valoarea lui <code>a</code>.
      Poți scrie și calcule: <code>[[a - b]]</code>, <code>[[2*x]]</code>. Fiecare elev primește alte valori.</p>
    {template.vars.map((v, i) => <div key={i} className="grid grid-cols-[4rem_1fr_1fr_1fr_auto] items-end gap-2">
      <Input label={i ? undefined : 'Variabilă'} aria-label="Numele variabilei" required value={v.name} onChange={e => setVar(i, { name: e.target.value.trim() })} />
      <Input label={i ? undefined : 'De la'} aria-label={'Minimul lui ' + v.name} required type="number" step="any" value={Number.isNaN(v.min) ? '' : v.min} onChange={e => setVar(i, { min: e.target.valueAsNumber })} />
      <Input label={i ? undefined : 'Până la'} aria-label={'Maximul lui ' + v.name} required type="number" step="any" value={Number.isNaN(v.max) ? '' : v.max} onChange={e => setVar(i, { max: e.target.valueAsNumber })} />
      <Input label={i ? undefined : 'Din cât în cât'} aria-label={'Pasul lui ' + v.name} required type="number" step="any" min="0" value={Number.isNaN(v.step) ? '' : v.step} onChange={e => setVar(i, { step: e.target.valueAsNumber })} />
      <Button variant="ghost" aria-label={'Elimină ' + v.name} disabled={template.vars.length < 2}
        onClick={() => change({ ...template, vars: template.vars.filter((_, j) => i !== j) })}>✕</Button>
    </div>)}
    {template.vars.length < 10 && <Button size="sm" variant="secondary" className="justify-self-start"
      onClick={() => change({ ...template, vars: [...template.vars, blankVar(free)] })}>+ Variabilă</Button>}
    <Textarea data-expression rows={2} label="Valori calculate (opțional) · una pe rând" placeholder="c = a*x + b" value={template.derived}
      onChange={e => change({ ...template, derived: e.target.value })}
      hint="Utile când vrei un rezultat „frumos”: alegi soluția x și calculezi c din ea." />
    <Textarea data-expression rows={2} label="Condiții (opțional) · una pe rând" placeholder="a >= b" value={template.conditions}
      onChange={e => change({ ...template, conditions: e.target.value })}
      hint="Ex.: a >= b · a != 0 · a % b = 0 (a se împarte exact la b) · prim(p). Merg și „și”, „sau”." />
    <Input data-expression label="Răspunsul corect (formulă)" required placeholder="a - b" value={template.answer}
      onChange={e => change({ ...template, answer: e.target.value })}
      hint="Operații: + − × ÷ * / ^ și funcțiile abs, min, max, round, sqrt, cmmdc, cmmmc." />
  </div>
}

function Preview({ variants }: { variants: Variant[] }) {
  return <div className="min-w-0 space-y-2 rounded-lg bg-slate-50 p-3">
    <p className="text-sm text-slate-500">{variants.length} variante diferite · câteva exemple:</p>
    {variants.slice(0, 5).map((v, i) => <p key={i} className="overflow-x-auto">
      <Tex className="whitespace-pre-wrap">{v.prompt}</Tex> <span className="text-emerald-700">→ {String(v.answer.value).replace('.', ',')}</span>
    </p>)}
  </div>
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
  const [random, setRandom] = useState(!!item?.template)
  const [template, setTemplate] = useState<Template>(item?.template ?? emptyTemplate())
  const [preview, setPreview] = useState<Variant[] | null>(null)
  const formRef = useRef<HTMLFormElement>(null)
  const templated = random && kind === 'numeric'
  const save = useMutation((row: Omit<WorksheetItem, 'id'>, variants: Variant[]) =>
    supabase.rpc('save_worksheet_item', { p_id: item?.id ?? null, p_item: row,
      p_variants: variants.map(({ prompt, answer, hint, solution }) => ({ prompt, answer, hint, solution })) }))

  /** Generează variantele din șablon cu textele din formular; null + mesaj dacă ceva nu merge. */
  function variantsFrom(form: FormData): Variant[] | null {
    const get = (name: string) => String(form.get(name) ?? '').trim()
    try {
      const variants = generate(template, { prompt: get('prompt'), hint: get('hint') || null, solution: get('solution') || null },
        Number(get('tolerance')) || 0)
      setPreview(variants)
      return variants
    } catch (e) {
      setPreview(null)
      setError(e instanceof TemplateError ? e.message : 'Șablonul nu poate fi folosit.')
      return null
    }
  }


  return <form ref={formRef} className="grid gap-4" onKeyDown={e => {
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
    let variants: Variant[] = []
    if (['prompt', 'hint', 'solution'].some(name => incompleteFormula(get(name)))) return setError('Completează formulele.')
    if (!get('prompt') || !get('solution')) return setError('Completează enunțul și soluția.')
    if (!templated && ['prompt', 'hint', 'solution'].some(n => hasPlaceholders(get(n))))
      return setError('Fără valori generate, scoate expresiile [[…]] din enunț, indiciu și soluție (sau bifează „Valori generate”).')
    switch (kind) {
      case 'numeric':
        if (templated) {
          const generated = variantsFrom(form)
          if (!generated) return
          variants = generated
          answer = generated[0].answer
        } else answer = { value: Number(get('value')), tolerance: Number(get('tolerance')) }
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
      position: Number(get('position')), points: Number(get('points')), template: templated ? template : null }, variants)
    if (!res.error) { close(); refresh() }
  }}>
    <Select label="Tip" value={kind} onChange={e => setKind(e.target.value as ItemKind)}>
      {Object.entries(kinds).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </Select>
    {kind === 'numeric' && <label className="flex items-center gap-2">
      <input type="checkbox" checked={random} onChange={e => { setRandom(e.target.checked); setPreview(null) }} />
      Valori generate aleatoriu · fiecare elev primește alte numere
    </label>}
    <Mixed label="Enunț" name="prompt" initial={item?.prompt}
      placeholder={templated ? 'Calculează [[a]] − [[b]] = ?' : 'Calculează $x^2 + 1$ pentru $x = 3$.'} />
    {templated && <TemplateFields template={template} change={t => { setTemplate(t); setPreview(null) }} />}
    {kind === 'numeric' && <div className="grid grid-cols-2 gap-3">
      {!templated && <Input label="Valoare" name="value" type="number" step="any" required defaultValue={key && 'value' in key && typeof key.value === 'number' ? key.value : ''} />}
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
    {templated && preview && <Preview variants={preview} />}
    {(error || save.error) && <ErrorBox message={error || save.error!} />}
    <div className="flex flex-wrap gap-2">
      <Button type="submit" loading={save.loading}>Salvează exercițiul</Button>
      {templated && <Button variant="secondary" onClick={() => { setError(''); variantsFrom(new FormData(formRef.current!)) }}>Vezi exemple</Button>}
      <Button variant="secondary" onClick={close}>Anulează</Button>
    </div>
  </form>
}
