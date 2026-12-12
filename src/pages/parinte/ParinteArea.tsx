import { Route, Routes } from 'react-router-dom'
import { RoleLayout, type NavItem } from '../../components/RoleLayout'
import Placeholder from '../Placeholder'
import { useAuth } from '../../lib/auth'
import { useKidMode } from '../../lib/kidMode'
import { KidArea, KidModeSetup } from './KidMode'
import Students from './Students'
import { Events, Notifications } from './Invitations'

// Zona /parinte/*. Faza 4.
const NAV: NavItem[] = [
  { to: '/parinte', label: 'Copiii mei', icon: '☺', end: true },
  { to: '/parinte/evenimente', label: 'Evenimente', icon: '★' },
  { to: '/parinte/notificari', label: 'Notificări', icon: '✉' },
  { to: '/parinte/mod-copil', label: 'Mod copil', icon: '◐' },
]

export default function ParinteArea() {
  const { profile } = useAuth()
  const kid = useKidMode(profile?.id)
  // în modul copil, toată zona /parinte arată doar fișele copilului, până la PIN-ul părintelui
  if (kid) return <KidArea key={kid.childId} mode={kid} />
  return (
    <RoleLayout nav={NAV}>
      <Routes key={profile?.id}>
        <Route index element={<Students />} />
        <Route path="evenimente" element={<Events />} />
        <Route path="evenimente/:id" element={<Events />} />
        <Route path="notificari" element={<Notifications />} />
        <Route path="mod-copil" element={<KidModeSetup />} />
        <Route path="*" element={<Placeholder title="Pagina nu există" backTo="/parinte" />} />
      </Routes>
    </RoleLayout>
  )
}
