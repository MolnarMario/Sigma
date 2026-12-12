import { useEffect, useState, type FormEvent } from 'react'
import { Link, Route, Routes, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Avatar } from '../../components/Avatar'
import { Badge, Button, Card, EmptyState, ErrorBox, Input, Loading, Modal, PageHeader } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { clearKidMode, startKidMode, type KidMode } from '../../lib/kidMode'
import { useMutation, useQuery } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import { useToast } from '../../lib/toast'
import type { Child } from '../../lib/types'
import { grades } from '../admin/admin'
import { Session } from '../Solve'
import { childSheets } from './sheets'

type Student = Pick<Child, 'id' | 'full_name' | 'grade'>

// ── Pornirea modului copil (/parinte/mod-copil), în contul normal al părintelui ──
export function KidModeSetup() {
  const { profile } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [selected, setSelected] = useState(params.get('copil') ?? '')
  const children = useQuery(() => supabase.from('children').select('id, full_name, grade').order('full_name')
    .overrideTypes<Student[], { merge: false }>(), [])
  const pin = useQuery<boolean>(() => supabase.rpc('kid_mode_available'), [])
  const child = children.data?.find(c => c.id === selected) ?? children.data?.[0]

  const start = () => {
    if (!profile || !child) return
    startKidMode({ profileId: profile.id, childId: child.id })
    navigate('/parinte', { replace: true })
  }

  return <>
    <PageHeader title="Mod copil"
      subtitle="Dă-i telefonul copilului: vede doar fișele lui, le rezolvă și le trimite. Nimic altceva din cont." />
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card title="Cine rezolvă?">
        {children.error ? <ErrorBox message={children.error} onRetry={children.refetch} /> : !children.data ? <Loading /> :
          !child ? <EmptyState title="Nu ai copii asociați contului" /> :
          <div className="grid gap-3" role="radiogroup" aria-label="Copilul">
            {children.data.map(c => <button key={c.id} type="button" role="radio" aria-checked={child.id === c.id}
              onClick={() => setSelected(c.id)}
              className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-left font-semibold hover:border-brand-500 aria-checked:border-brand-600 aria-checked:bg-brand-50 aria-checked:text-brand-800">
              <Avatar name={c.full_name} kind="elev" />
              <span>{c.full_name}<span className="block text-xs font-normal">Clasa {grades[c.grade]}</span></span>
            </button>)}
          </div>}
      </Card>
      <Card title="Cum ieși">
        <ul className="list-disc space-y-2 pl-5 text-sm text-slate-600">
          <li>Apeși „🔒 Ieși” (sus, în dreapta) și scrii <b>PIN-ul de 6 cifre</b> primit pe WhatsApp odată cu contul.</li>
          <li>După 5 PIN-uri greșite, ieșirea se blochează 15 minute.</li>
          <li>Ai uitat PIN-ul? Poți ieși din cont și intra din nou cu parola. Adminul îți poate trimite un PIN nou.</li>
          <li>Modul copil rămâne doar pe acest dispozitiv. Pe alt telefon contul tău e normal.</li>
        </ul>
        {pin.error ? <div className="mt-4"><ErrorBox message={pin.error} onRetry={pin.refetch} /></div> :
          pin.data === false && <p role="alert" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
            Contul tău nu are încă un PIN. Cere administratorului să îți reseteze parola: primești pe WhatsApp o parolă
            nouă și PIN-ul pentru modul copil.
          </p>}
        <Button className="mt-4 w-full" size="lg" disabled={!child || pin.data !== true} loading={pin.loading && pin.data === null}
          onClick={start}>
          {child ? 'Pornește modul copil pentru ' + child.full_name.split(' ')[0] : 'Pornește modul copil'}
        </Button>
      </Card>
    </div>
  </>
}

// ── Modul copil activ: înlocuiește toată zona /parinte ──
export function KidArea({ mode }: { mode: KidMode }) {
  const [exiting, setExiting] = useState(false)
  const child = useQuery(() => supabase.from('children').select('id, full_name, grade').eq('id', mode.childId)
    .maybeSingle().overrideTypes<Student, { merge: false }>(), [mode.childId])
  const name = child.data?.full_name ?? ''

  return (
    <div className="flex min-h-screen flex-col bg-sky-50/60">
      <header className="sticky top-0 z-30 border-b border-sky-100 bg-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Link to="/parinte" className="flex min-w-0 items-center gap-2 font-bold text-brand-700">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-600 text-white">Σ</span>
            <span className="truncate">{name ? 'Salut, ' + name.split(' ')[0] + '!' : 'Sigma'}</span>
          </Link>
          <div className="flex shrink-0 items-center gap-2">
            <Badge tone="blue">Mod copil</Badge>
            <Button variant="ghost" size="sm" onClick={() => setExiting(true)}>🔒 Ieși</Button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6">
        {child.error ? <ErrorBox message={child.error} onRetry={child.refetch} /> : child.loading && !child.data ? <Loading /> :
          <Routes>
            <Route path="fisa/:token" element={<KidSheet />} />
            <Route path="*" element={<KidSheets childId={mode.childId} name={name} />} />
          </Routes>}
      </main>
      {exiting && <ExitDialog onClose={() => setExiting(false)} />}
    </div>
  )
}

function KidSheets({ childId, name }: { childId: string; name: string }) {
  const sheets = useQuery(() => childSheets(childId), [childId])
  if (sheets.error) return <ErrorBox message={sheets.error} onRetry={sheets.refetch} />
  if (!sheets.data) return <Loading />
  const todo = sheets.data.filter(s => !s.submitted_at && s.token)
  const done = sheets.data.filter(s => s.submitted_at)
  return <div className="space-y-6">
    <PageHeader title="Fișele mele" subtitle={name && (todo.length
      ? `Ai ${todo.length === 1 ? 'o fișă' : todo.length + ' fișe'} de rezolvat. Spor!`
      : 'Ai rezolvat tot. Bravo!')} />
    {todo.length ? <div className="grid gap-3 sm:grid-cols-2">
      {todo.map(s => <Link key={s.id} to={'/parinte/fisa/' + encodeURIComponent(s.token!)}
        className="group rounded-2xl border-2 border-brand-200 bg-white p-5 shadow-sm transition hover:border-brand-500 focus-visible:outline-2 focus-visible:outline-brand-500">
        <p className="text-lg font-bold text-slate-900">{s.worksheet_title}</p>
        <p className="mt-1 text-sm text-slate-500">
          {s.due_at ? 'Termen: ' + new Date(s.due_at).toLocaleString('ro-RO', { dateStyle: 'medium', timeStyle: 'short' }) : 'Fără termen'}
        </p>
        <p className="mt-4 font-semibold text-brand-700 group-hover:underline">
          {s.started_at ? 'Continuă →' : 'Începe →'}
        </p>
      </Link>)}
    </div> : <EmptyState title="Nicio fișă nouă" description="Când profesorul îți trimite o fișă, apare aici." />}
    {done.length > 0 && <Card title="Trimise">
      <div className="divide-y divide-slate-100">
        {done.map(s => <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
          <span className="font-medium">{s.worksheet_title}</span>
          <Badge tone="green">{s.score} / {s.max_score} puncte</Badge>
        </div>)}
      </div>
    </Card>}
  </div>
}

function KidSheet() {
  const { token } = useParams()
  return <div className="space-y-4">
    <Link to="/parinte" className="inline-block font-medium text-brand-700 hover:underline">← Fișele mele</Link>
    <Session key={token} token={token!} />
  </div>
}

type ExitResult = { ok: boolean; attempts_left?: number; locked?: boolean; retry_minutes?: number; no_pin?: boolean }

function ExitDialog({ onClose }: { onClose: () => void }) {
  const { signOut } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const [pin, setPin] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [forgot, setForgot] = useState(false)
  // dialogul nativ mută focusul pe primul buton după montare; îl aducem înapoi pe PIN
  useEffect(() => {
    const timer = setTimeout(() => document.getElementById('kid-pin')?.focus(), 0)
    return () => clearTimeout(timer)
  }, [])
  const check = useMutation((p: string) => supabase.rpc('kid_mode_exit', { p_pin: p }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!/^\d{6}$/.test(pin)) return setProblem('PIN-ul are exact 6 cifre.')
    const res = await check.mutate(pin)
    const data = res.data as ExitResult | null, error = res.error
    setPin('')
    if (error || !data) return setProblem(error ?? 'Nu am putut verifica PIN-ul. Încearcă din nou.')
    if (data.ok) {
      clearKidMode()
      toast.success('Ai ieșit din modul copil')
      navigate('/parinte', { replace: true })
      return
    }
    setProblem(data.locked ? `Prea multe încercări greșite. Încearcă din nou peste ${data.retry_minutes} min.`
      : data.no_pin ? 'Contul nu are PIN. Ieși din cont și intră din nou cu parola.'
      : data.attempts_left ? `PIN greșit. Mai ai ${data.attempts_left === 1 ? 'o încercare' : data.attempts_left + ' încercări'}.`
      : 'PIN greșit. Ieșirea e blocată 15 minute.')
  }

  const logout = async () => {
    await signOut() // închide și modul copil; intrarea înapoi cere parola
    navigate('/', { replace: true })
  }

  return (
    <Modal open onClose={onClose} size="sm" title="Ieși din modul copil" footer={<>
      <Button variant="ghost" onClick={onClose}>Rămân aici</Button>
      <Button type="submit" form="kid-exit" loading={check.loading} disabled={pin.length !== 6}>Deblochează</Button>
    </>}>
      <form id="kid-exit" onSubmit={submit} className="space-y-3">
        <p className="text-sm text-slate-600">Doar pentru părinte: scrie PIN-ul de 6 cifre primit pe WhatsApp.</p>
        <Input id="kid-pin" label="PIN" type="password" inputMode="numeric" autoComplete="off" maxLength={6}
          pattern="[0-9]{6}" value={pin} error={problem ?? undefined} className="text-center text-2xl tracking-[0.5em]"
          onChange={e => { setPin(e.target.value.replace(/\D/g, '').slice(0, 6)); setProblem(null) }} />
      </form>
      <div className="mt-4 border-t border-slate-100 pt-3 text-sm">
        {!forgot ? <button type="button" className="font-medium text-brand-700 hover:underline" onClick={() => setForgot(true)}>
          Am uitat PIN-ul
        </button> : <div className="space-y-2 text-slate-600">
          <p>Poți ieși din cont: pentru a intra din nou e nevoie de parolă. Un PIN nou primești de la administrator,
            odată cu o parolă nouă.</p>
          <Button variant="secondary" size="sm" onClick={logout}>Ieși din cont</Button>
        </div>}
      </div>
    </Modal>
  )
}
