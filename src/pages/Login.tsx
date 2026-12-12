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

export default function Login() {
  const { loading, session, profile, signIn } = useAuth()
  const location = useLocation()
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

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
    setSubmitting(true)
    const msg = await signIn(login, password)
    // la succes, sesiunea apare imediat și componenta face redirect singură
    if (msg) {
      setSubmitting(false)
      setError(msg)
    }
  }

  async function demoLogin(demoEmail: string) {
    setLogin(demoEmail)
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
        <h1 className="mb-1 text-lg font-semibold text-slate-900">Intră în cont</h1>
        <p className="mb-5 text-sm text-slate-500">
          Contul și parola le primești de la administrator. Ai uitat parola? Cere-i una nouă.
        </p>

        {!supabaseConfigured && (
          <p className="mb-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Aplicația nu e conectată la Supabase (lipsește <code>.env.local</code>).
          </p>
        )}

        <form onSubmit={submit} className="space-y-4" noValidate>
          <Input
            label="Email sau telefon"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            placeholder="nume@exemplu.ro sau 07xx xxx xxx"
          />
          <Input
            label="Parolă"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          {error && (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <Button
            type="submit"
            size="lg"
            className="w-full"
            loading={submitting}
            disabled={!login.trim() || !password}
          >
            Intră în cont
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
