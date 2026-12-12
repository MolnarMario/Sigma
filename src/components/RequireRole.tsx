import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { ROLE_HOME, useAuth } from '../lib/auth'
import type { Role } from '../lib/types'
import NotLinked from '../pages/NotLinked'
import { Loading } from './ui'

/**
 * Protejează o zonă din aplicație:
 *  - fără sesiune → pagina de login (/) (și revine aici după login)
 *  - cont fără profil → ecranul „cont neasociat”
 *  - alt rol → panoul rolului său
 *
 * E doar pentru UX: securitatea reală e RLS-ul din baza de date.
 */
export function RequireRole({ role, children }: { role: Role | Role[]; children: ReactNode }) {
  const { loading, session, profile } = useAuth()
  const location = useLocation()

  if (loading) return <FullScreenLoading />
  if (!session) return <Navigate to="/" replace state={{ from: location.pathname + location.search }} />
  if (!profile) return <NotLinked />

  const allowed = Array.isArray(role) ? role : [role]
  if (!allowed.includes(profile.role)) return <Navigate to={ROLE_HOME[profile.role]} replace />

  return <>{children}</>
}

export function FullScreenLoading() {
  return (
    <div className="grid min-h-screen place-items-center">
      <Loading />
    </div>
  )
}
