import { useEffect, useState, type ReactNode } from 'react'
import { Tex } from '../components/Tex'
import { supabase, supabaseConfigured } from '../lib/supabase'
import type { Fisa } from '../lib/types'

type Status =
  | { state: 'missing-env' }
  | { state: 'checking' }
  | { state: 'ok'; fisa: Fisa | null }
  | { state: 'error'; message: string }

// Faza 0: pagina de stare. Arată că frontend-ul, Supabase și KaTeX funcționează împreună.
export default function Home() {
  const [status, setStatus] = useState<Status>(
    supabaseConfigured ? { state: 'checking' } : { state: 'missing-env' },
  )

  useEffect(() => {
    if (!supabaseConfigured) return
    // fisa_get e apelabilă anonim, deci e un test bun: dacă răspunde, baza + migrațiile sunt OK.
    supabase.rpc('fisa_get', { p_token: 'demo-irina' }).then(({ data, error }) => {
      if (error) setStatus({ state: 'error', message: error.message })
      else setStatus({ state: 'ok', fisa: data as Fisa | null })
    })
  }, [])

  return (
    <div className="space-y-8">
      <section>
        <p className="text-sm font-semibold tracking-wide text-accent-500 uppercase">Faza 0 · Setup</p>
        <h1 className="mt-1 text-3xl font-bold text-slate-900">
          Σigma <span className="text-slate-400">— gestiune educațională pentru Mate Interactiva</span>
        </h1>
        <p className="mt-3 max-w-2xl text-slate-600">
          Grupe, abonamente, prezențe, fișe interactive și notificări pentru părinți. Adminul vede tot,
          profesorul doar grupele lui, părintele doar elevii lui — garantat de baza de date, nu de noroc.
        </p>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <Card title="Conexiune Supabase">
          {status.state === 'missing-env' && (
            <p className="text-amber-700">
              Lipsesc variabilele de mediu. Copiați <code>.env.example</code> în <code>.env.local</code> și
              completați URL-ul și cheia publishable (vezi README).
            </p>
          )}
          {status.state === 'checking' && <p className="text-slate-500">Se verifică…</p>}
          {status.state === 'error' && (
            <p className="text-red-700">
              Eroare: {status.message}. Ați rulat migrațiile din <code>supabase/migrations</code>?
            </p>
          )}
          {status.state === 'ok' && status.fisa && (
            <p className="text-emerald-700">
              ✓ Conectat. Fișa demo „{status.fisa.title}” a lui {status.fisa.child_name}: scor{' '}
              {Number(status.fisa.score)} / {Number(status.fisa.max_score)}.
            </p>
          )}
          {status.state === 'ok' && !status.fisa && (
            <p className="text-amber-700">✓ Conectat, dar datele demo lipsesc. Rulați <code>supabase/seed.sql</code>.</p>
          )}
        </Card>

        <Card title="Formule (KaTeX)">
          <Tex className="text-lg">{'Calculează $\\dfrac{1}{2} + \\dfrac{1}{3} = \\dfrac{5}{6}$ și $\\sqrt{144} = 12$.'}</Tex>
        </Card>
      </section>
    </div>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="mb-2 font-semibold text-slate-800">{title}</h2>
      {children}
    </div>
  )
}
