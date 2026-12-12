import { Route, Routes } from 'react-router-dom'
import { RoleLayout, type NavItem } from '../../components/RoleLayout'
import Placeholder from '../Placeholder'
import { useAuth } from '../../lib/auth'
import Students from './Students'
import { Events, Notifications } from './Invitations'

// Zona /parinte/*. Faza 4.
const NAV: NavItem[] = [
  { to: '/parinte', label: 'Elevii mei', icon: '☺', end: true },
  { to: '/parinte/evenimente', label: 'Evenimente', icon: '★' },
  { to: '/parinte/notificari', label: 'Notificări', icon: '✉' },
]

export default function ParinteArea() {
  const { profile } = useAuth()
  return (
    <RoleLayout nav={NAV}>
      <Routes key={profile?.id}>
        <Route index element={<Students />} />
        <Route path="evenimente" element={<Events />} />
        <Route path="evenimente/:id" element={<Events />} />
        <Route path="notificari" element={<Notifications />} />
        <Route path="*" element={<Placeholder title="Pagina nu există" backTo="/parinte" />} />
      </Routes>
    </RoleLayout>
  )
}
