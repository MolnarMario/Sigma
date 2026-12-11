import type { ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { ROLE_HOME, ROLE_LABEL, useAuth } from '../lib/auth'

export interface NavItem {
  to: string
  label: string
  icon: string
  /** true pentru pagina de start a zonei (altfel ar fi „activă” pe toate subpaginile) */
  end?: boolean
}

/**
 * Cadrul comun pentru zonele logate: meniu lateral pe desktop, tab-uri orizontale pe mobil,
 * numele utilizatorului și butonul „Ieșire”.
 */
export function RoleLayout({ nav, children }: { nav: NavItem[]; children: ReactNode }) {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()
  if (!profile) return null // RequireRole garantează profilul

  const logout = async () => {
    await signOut()
    navigate('/login', { replace: true })
  }
  const initials = profile.full_name
    .split(/\s+/)
    .filter((w) => w && !w.endsWith('.'))
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      isActive ? 'bg-brand-50 text-brand-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
    }`
  const tabClass = ({ isActive }: { isActive: boolean }) =>
    `flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap ${
      isActive ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500'
    }`

  return (
    <div className="flex min-h-screen">
      {/* ── desktop: meniu lateral ── */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <Link to={ROLE_HOME[profile.role]} className="flex items-center gap-2 px-5 py-4 text-lg font-bold text-brand-700">
          <span className="grid size-8 place-items-center rounded-lg bg-brand-600 text-white">Σ</span>
          Sigma
        </Link>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
          {nav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={linkClass}>
              <span className="w-5 text-center" aria-hidden="true">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-3">
          <div className="flex items-center gap-3 px-2 py-2">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700">
              {initials || '?'}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-slate-800">{profile.full_name}</p>
              <p className="text-xs text-slate-500">{ROLE_LABEL[profile.role]}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="mt-1 w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            ↩ Ieșire
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* ── mobil: bară sus + tab-uri ── */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white md:hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-2.5">
            <Link to={ROLE_HOME[profile.role]} className="flex items-center gap-2 font-bold text-brand-700">
              <span className="grid size-7 place-items-center rounded-lg bg-brand-600 text-sm text-white">Σ</span>
              Sigma
            </Link>
            <div className="flex min-w-0 items-center gap-3">
              <span className="truncate text-sm text-slate-600">{profile.full_name}</span>
              <button type="button" onClick={logout} className="shrink-0 text-sm font-medium text-brand-600">
                Ieșire
              </button>
            </div>
          </div>
          {nav.length > 1 && (
            <nav className="flex overflow-x-auto px-2 [scrollbar-width:none]">
              {nav.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end} className={tabClass}>
                  <span aria-hidden="true">{item.icon}</span>
                  {item.label}
                </NavLink>
              ))}
            </nav>
          )}
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  )
}
