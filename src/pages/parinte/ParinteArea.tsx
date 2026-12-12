import { Route, Routes } from 'react-router-dom'
import { RoleLayout, type NavItem } from '../../components/RoleLayout'
import Placeholder from '../Placeholder'

// Zona /parinte/*. Faza 4.
const NAV: NavItem[] = [
  { to: '/parinte', label: 'Elevii mei', icon: '☺', end: true },
  { to: '/parinte/evenimente', label: 'Evenimente', icon: '★' },
  { to: '/parinte/notificari', label: 'Notificări', icon: '✉' },
]

export default function ParinteArea() {
  return (
    <RoleLayout nav={NAV}>
      <Routes>
        <Route index element={<Placeholder title="Elevii mei" phase={4} />} />
        <Route path="evenimente" element={<Placeholder title="Evenimente" phase={4} />} />
        <Route path="evenimente/:id" element={<Placeholder title="Eveniment" phase={4} />} />
        <Route path="notificari" element={<Placeholder title="Notificări" phase={4} />} />
        <Route path="*" element={<Placeholder title="Pagina nu există" backTo="/parinte" />} />
      </Routes>
    </RoleLayout>
  )
}
