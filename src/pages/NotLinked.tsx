import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../components/ui'
import { useAuth } from '../lib/auth'

/**
 * Cont creat cu un email pe care adminul nu l-a adăugat (nu există profil cu acel email).
 * Dacă adminul adaugă profilul ulterior, trigger-ul îl leagă imediat; „Verifică din nou” îl preia.
 */
export default function NotLinked() {
  const { session, signOut, reloadProfile } = useAuth()
  const navigate = useNavigate()
  const [checking, setChecking] = useState(false)

  return (
    <div className="grid min-h-screen place-items-center px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-amber-50 text-2xl">🔒</div>
        <h1 className="mt-4 text-xl font-bold text-slate-900">Contul tău nu e asociat</h1>
        <p className="mt-2 text-slate-600">
          Adresa <strong className="text-slate-800">{session?.user.email}</strong> nu apare în evidența
          Mate Interactiva. Contactează administratorul ca să te adauge, apoi intră din nou în cont cu
          același email.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button
            loading={checking}
            onClick={async () => {
              setChecking(true)
              await reloadProfile()
              setChecking(false)
            }}
          >
            Verifică din nou
          </Button>
          <Button
            variant="secondary"
            onClick={async () => {
              await signOut()
              navigate('/login', { replace: true })
            }}
          >
            Ieși din cont
          </Button>
        </div>
      </div>
    </div>
  )
}
