import { lazy, Suspense } from 'react'
import { Link, Outlet, Route, Routes } from 'react-router-dom'
import { FullScreenLoading, RequireRole } from './components/RequireRole'
import { ROLE_HOME, useAuth } from './lib/auth'
import Login from './pages/Login'
import MathKeyboard from './components/MathKeyboard'
import Placeholder from './pages/Placeholder'

// fiecare zonă se descarcă doar când e deschisă (un părinte nu încarcă tot modulul admin)
const Solve = lazy(() => import('./pages/Solve'))
const AdminArea = lazy(() => import('./pages/admin/AdminArea'))
const ProfesorArea = lazy(() => import('./pages/profesor/ProfesorArea'))
const ParinteArea = lazy(() => import('./pages/parinte/ParinteArea'))

// Harta rutelor. Fiecare zonă logată își definește subrutele și meniul în pages/<rol>/<Rol>Area.tsx,
// ca fazele 2–5 să se poată lucra în paralel fără conflicte în acest fișier.
export default function App() {
  return (
    <Suspense fallback={<FullScreenLoading />}>
      <Routes>
        {/* pagina principală e login-ul; cine e deja logat e trimis direct în panoul rolului său.
            /login rămâne pentru link-urile deja trimise utilizatorilor. */}
        <Route path="/" element={<Login />} />
        <Route path="/login" element={<Login />} />

        <Route path="/admin/*" element={<RequireRole role="admin"><AdminArea /></RequireRole>} />
        <Route path="/profesor/*" element={<RequireRole role="profesor"><ProfesorArea /></RequireRole>} />
        <Route path="/parinte/*" element={<RequireRole role="parinte"><ParinteArea /></RequireRole>} />

        <Route element={<PublicLayout />}>
          {/* fără cont: elevul deschide link-ul primit de părinte */}
          <Route path="/fisa/:token" element={<Solve />} />
          <Route path="*" element={<Placeholder title="Pagina nu există" />} />
        </Route>
      </Routes>
      <MathKeyboard />
    </Suspense>
  )
}

function PublicLayout() {
  const { session, profile } = useAuth()
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold text-brand-700">
            <span className="grid size-8 place-items-center rounded-lg bg-brand-600 text-white">Σ</span>
            Sigma
          </Link>
          {session && profile ? (
            <Link to={ROLE_HOME[profile.role]} className="text-sm font-medium text-brand-600 hover:text-brand-700">
              Panoul meu →
            </Link>
          ) : (
            <Link to="/" className="text-sm font-medium text-brand-600 hover:text-brand-700">
              Intră în cont
            </Link>
          )}
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <Outlet />
      </main>

      <footer className="py-6 text-center text-xs text-slate-400">
        Sigma · suma tuturor problemelor administrative, rezolvată · Code &amp; Cookies 2026
      </footer>
    </div>
  )
}
