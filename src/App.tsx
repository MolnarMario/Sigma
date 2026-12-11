import { Link, Route, Routes } from 'react-router-dom'
import Home from './pages/Home'
import Placeholder from './pages/Placeholder'

// Hartă de rute. Fiecare placeholder spune în ce fază se construiește pagina.
export default function App() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <Link to="/" className="flex items-center gap-2 text-lg font-bold text-brand-700">
            <span className="grid size-8 place-items-center rounded-lg bg-brand-600 text-white">Σ</span>
            Sigma
          </Link>
          <Link to="/login" className="text-sm font-medium text-brand-600 hover:text-brand-700">
            Intră în cont
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Placeholder title="Autentificare" phase={1} />} />
          <Route path="/admin/*" element={<Placeholder title="Panou admin" phase={2} />} />
          <Route path="/profesor/*" element={<Placeholder title="Panou profesor" phase={3} />} />
          <Route path="/parinte/*" element={<Placeholder title="Panou părinte" phase={4} />} />
          <Route path="/fisa/:token" element={<Placeholder title="Rezolvare fișă" phase={5} />} />
          <Route path="*" element={<Placeholder title="Pagina nu există" />} />
        </Routes>
      </main>

      <footer className="py-6 text-center text-xs text-slate-400">
        Sigma · suma tuturor problemelor administrative, rezolvată · Code &amp; Cookies 2026
      </footer>
    </div>
  )
}
