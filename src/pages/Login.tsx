import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router-dom'
import { FullScreenLoading } from '../components/RequireRole'
import { Button, Input } from '../components/ui'
import { ROLE_HOME, ROLE_LABEL, useAuth } from '../lib/auth'
import { supabaseConfigured } from '../lib/supabase'
import type { Role } from '../lib/types'
import NotLinked from './NotLinked'

// Conturile din `npm run demo:users`, ca juriul să poată intra dintr-un click.
// Scoateți lista (sau puneți VITE_HIDE_DEMO=1) când aplicația ajunge la utilizatori reali.
const DEMO_PASSWORD = 'sigma2026'
const DEMO_ACCOUNTS: { email: string; role: Role; who: string }[] = [
  { email: 'admin@sigma.demo', role: 'admin', who: 'Administrator' },
  { email: 'prof.ionescu@sigma.demo', role: 'profesor', who: 'Prof. Ionescu' },
  { email: 'prof.marin@sigma.demo', role: 'profesor', who: 'Prof. Marin' },
  { email: 'parinte.popescu@sigma.demo', role: 'parinte', who: 'Fam. Popescu' },
  { email: 'parinte.dumitru@sigma.demo', role: 'parinte', who: 'Fam. Dumitru' },
  { email: 'parinte.stan@sigma.demo', role: 'parinte', who: 'Fam. Stan' },
  { email: 'parinte.georgescu@sigma.demo', role: 'parinte', who: 'Fam. Georgescu' },
]
const SHOW_DEMO = import.meta.env.VITE_HIDE_DEMO !== '1'

type Mode = 'login' | 'signup'

export default function Login() {
  const { loading, session, profile, signIn, signUp } = useAuth()
  const location = useLocation()
  const [mode, setMode] = useState<Mode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [password2, setPassword2] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const switchMode = (m: Mode) => {
    setMode(m)
    setError(null)
    setNotice(null)
  }

  if (loading) return <FullScreenLoading />
  if (session && !profile) return <NotLinked />
  if (session && profile) {
    // revenim unde voia să ajungă, dacă e în zona rolului său
    const from = (location.state as { from?: string } | null)?.from
    const home = ROLE_HOME[profile.role]
    const target = from && (from === home || from.startsWith(home + '/')) ? from : home
    return <Navigate to={target} replace />
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setNotice(null)
    if (mode === 'signup' && password !== password2) {
      setError('Parolele nu coincid.')
      return
    }
    setSubmitting(true)
    const msg = mode === 'login' ? await signIn(email, password) : await signUp(email, password)
    // la succes, sesiunea apare imediat și componenta face redirect singură
    if (msg) {
      setSubmitting(false)
      if (msg.startsWith('Ți-am trimis')) setNotice(msg)
      else setError(msg)
    }
  }

  async function demoLogin(demoEmail: string) {
    setMode('login')
    setEmail(demoEmail)
    setPassword(DEMO_PASSWORD)
    setError(null)
    setSubmitting(true)
    const msg = await signIn(demoEmail, DEMO_PASSWORD)
    if (msg) {
      setSubmitting(false)
      setError(msg)
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-b from-brand-50 to-slate-50 px-4 py-10">
      <Link to="/" className="mb-6 flex items-center gap-2 text-2xl font-bold text-brand-700">
        <span className="grid size-10 place-items-center rounded-xl bg-brand-600 text-white">Σ</span>
        Sigma
      </Link>

      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div role="tablist" className="mb-5 grid grid-cols-2 rounded-lg bg-slate-100 p-1 text-sm font-medium">
          {(['login', 'signup'] as const).map((m) => (
            <button
              key={m}
              role="tab"
              type="button"
              aria-selected={mode === m}
              onClick={() => switchMode(m)}
              className={`rounded-md py-1.5 transition-colors ${mode === m ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
            >
              {m === 'login' ? 'Intră în cont' : 'Creează cont'}
            </button>
          ))}
        </div>

        {mode === 'signup' && (
          <p className="mb-4 rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand-700">
            Folosește emailul pe care l-ai dat la înscriere. Contul se leagă automat de copilul tău
            (sau de grupele tale, dacă ești profesor).
          </p>
        )}

        {!supabaseConfigured && (
          <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Aplicația nu e conectată la Supabase (lipsește <code>.env.local</code>).
          </p>
        )}

        <form onSubmit={submit} className="space-y-4" noValidate>
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            inputMode="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="nume@exemplu.ro"
          />
          <Input
            label="Parolă"
            type="password"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            hint={mode === 'signup' ? 'Cel puțin 6 caractere.' : undefined}
          />
          {mode === 'signup' && (
            <Input
              label="Confirmă parola"
              type="password"
              autoComplete="new-password"
              required
              value={password2}
              onChange={(e) => setPassword2(e.target.value)}
            />
          )}

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              {notice}
            </p>
          )}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={submitting}
            disabled={!email || !password || (mode === 'signup' && !password2)}
          >
            {mode === 'login' ? 'Intră în cont' : 'Creează cont'}
          </Button>
        </form>
      </div>

      {SHOW_DEMO && (
        <div className="mt-6 w-full max-w-sm">
          <p className="mb-2 text-center text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Conturi demo · un click
          </p>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                disabled={submitting}
                onClick={() => demoLogin(a.email)}
                className={`rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm shadow-sm hover:border-brand-500 disabled:opacity-60 ${a.role === 'admin' ? 'col-span-2' : ''}`}
              >
                <span className="block font-medium text-slate-800">{a.who}</span>
                <span className="block text-xs text-slate-500">{ROLE_LABEL[a.role]}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
