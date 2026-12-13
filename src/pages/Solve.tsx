import { incompleteFormula, numericValue } from '../components/mathInput'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { Button, Card, ErrorBox, Loading, PageHeader } from '../components/ui'
import { Tex } from '../components/Tex'
import { useMutation, useQuery } from '../lib/query'
import { supabase } from '../lib/supabase'
import type { FisaCheckResult, FisaItem, GivenAnswer } from '../lib/types'

import MathField from '../components/MathField'
import MathKeyboard from '../components/MathKeyboard'

type Answer = GivenAnswer
type Item = FisaItem
type Score = { score: number; max_score: number }
type Sheet = Score & { title: string; description: string | null; child_name: string; due_at: string | null; submitted_at: string | null
  attempt: number; can_retry: boolean; items: Item[] }

export default function Solve() {
  const { token } = useParams()
  return <Session key={token} token={token!} />
}

function Session({ token }: { token: string }) {
  const { data, error, loading, refetch } = useQuery<Sheet>(() => supabase.rpc('fisa_get', { p_token: token }), [token])
  const [updates, setUpdates] = useState<Record<string, FisaCheckResult>>({})
  const [score, setScore] = useState<Score>()
  const submit = useMutation(() => supabase.rpc('fisa_submit', { p_token: token }))
  const retry = useMutation(() => supabase.rpc('fisa_retry', { p_token: token }))
  if (loading) return <Loading />
  if (!data) return <ErrorBox message={error ?? 'Link invalid sau expirat.'} onRetry={refetch} />
  const result = score ?? (data.submitted_at ? data : null)
  const canRepeat = data.can_retry && data.attempt <= 50
  const done = data.items.filter(i => (updates[i.id] ?? i.state)?.done).length
  return <div className="mx-auto max-w-2xl space-y-5">
    <PageHeader title={data.title} subtitle={data.child_name + (data.attempt > 1 ? ' · Încercarea ' + data.attempt : '')
      + (data.due_at ? ' · Termen ' + new Date(data.due_at).toLocaleString('ro-RO') : '')} />
    {result ? <Card title="Fișă trimisă">
      <p className="text-3xl font-bold text-brand-700">{result.score} / {result.max_score} puncte</p>
      {canRepeat && <div className="mt-4 space-y-2">
        <p>Poți relua fișa. Scorul acestei încercări rămâne în istoric.</p>
        {retry.error && <ErrorBox message={retry.error} />}
        <Button loading={retry.loading} onClick={async () => {
          if ((await retry.mutate()).error) return
          setScore(undefined)
          setUpdates({})
          await refetch()
          window.scrollTo(0, 0)
        }}>Reia fișa</Button>
      </div>}
    </Card> : <>
      <MathKeyboard />
      {data.description && <Tex>{data.description}</Tex>}
      <p>{data.can_retry ? (canRepeat ? 'Poți relua fișa după trimitere.' : 'Aceasta este ultima completare permisă.') + ' Vei vedea scorul final, fără soluții.' : 'Poți trimite fișa o singură dată.'}</p>
      <p>{done} din {data.items.length} rezolvate · Ai două încercări pe exercițiu. A doua valorează jumătate din punctaj.</p>
      <progress className="w-full accent-brand-600" value={done} max={data.items.length || 1} />
      {data.items.map((item, i) => <Exercise key={item.id + ':' + data.attempt} item={item} number={i+1} token={token}
        practice={data.can_retry} state={updates[item.id] ?? item.state} update={state => setUpdates(prev => ({ ...prev, [item.id]: state }))} />)}
      {submit.error && <ErrorBox message={submit.error} />}
      <Button className="w-full" disabled={!done || done !== data.items.length} loading={submit.loading}
        onClick={async () => {
          const res = await submit.mutate()
          if (res.data) { setScore(res.data as Score); window.scrollTo(0, 0) }
        }}>Trimite fișa</Button>
    </>}
  </div>
}

function Exercise({ item, number, token, state, update, practice }: {
  item: Item; number: number; token: string; practice: boolean; state: FisaCheckResult | null; update: (result: FisaCheckResult) => void
}) {
  const [answer, setAnswer] = useState<Answer | undefined>(state?.answer)
  const value = answer && 'value' in answer ? answer.value : ''
  const multiple = item.kind === 'grila' && item.multiple
  const selected = answer && 'indices' in answer ? answer.indices : []
  const choices = item.kind === 'adevarat_fals' ? ['Adevărat', 'Fals'] : item.options
  const check = useMutation(() => supabase.rpc('fisa_check', { p_token: token, p_item: item.id, p_answer: item.kind === 'numeric' ? { value: numericValue(String(value)) } : answer }))
  const feedback = { ...item, ...state }
  return <Card title={'Exercițiul ' + number} actions={item.points + ' p'}>
    <div className="space-y-4">
      <Tex className="block overflow-x-auto py-2 text-lg whitespace-pre-wrap">{item.prompt}</Tex>
      {!state?.done && <fieldset disabled={check.loading} className="grid min-w-0 gap-3">
        {item.kind === 'grila' && <legend className="mb-2 text-sm text-slate-600">
          {multiple ? 'Bifează toate variantele corecte (sunt cel puțin două).' : 'Alege o singură variantă.'}
        </legend>}
        {choices ? choices.map((choice, i) => <label key={i} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 has-checked:bg-brand-50">
          <input type={multiple ? 'checkbox' : 'radio'} name={item.id} className="size-5 shrink-0 accent-brand-600"
            checked={multiple ? selected.includes(i) : item.kind === 'grila' ? !!answer && 'index' in answer && answer.index === i : value === (i === 0)}
            onChange={e => {
              if (multiple) setAnswer({ indices: e.target.checked ? [...selected, i] : selected.filter(j => j !== i) })
              else setAnswer(item.kind === 'grila' ? { index: i } : { value: i === 0 })
            }} />
          <Tex className="overflow-x-auto">{choice}</Tex>
        </label>) :
          <MathField label="Răspuns" value={String(value)} change={v => setAnswer({ value: v })}
            placeholder={item.kind === 'numeric' ? '5/6 sau 0,83' : undefined} />}
        <Button loading={check.loading} disabled={!answer || (multiple && selected.length < 2) || ('value' in answer && (!String(value).trim() || incompleteFormula(String(value))))}
          onClick={async () => {
            const res = await check.mutate()
            if (res.data) update(res.data as FisaCheckResult)
          }}>Verifică</Button>
      </fieldset>}
      {check.error && <ErrorBox message={check.error} />}
      {state && <div role="status" className="overflow-x-auto rounded-lg bg-slate-50 p-3">
        {practice ? <b>{state.done ? 'Răspuns înregistrat.' : 'Mai încearcă o dată.'}</b> :
          state.correct ? <b className="block text-emerald-700 motion-safe:animate-[pulse_0.6s_ease-in-out]">✓ Corect! +{state.earned} p</b> :
          state.done ? <b className="text-red-700">Exercițiu încheiat · 0 p</b> :
          <><b>Mai încearcă o dată. </b>{feedback.hint && <Tex>{feedback.hint}</Tex>}</>}
        {!practice && state.done && feedback.solution && <p className="mt-2">Soluție · <Tex>{feedback.solution}</Tex></p>}
      </div>}
    </div>
  </Card>
}
