import { Route, Routes } from 'react-router-dom'
import { RoleLayout, type NavItem } from '../../components/RoleLayout'
import Placeholder from '../Placeholder'

// Zona /admin/*. Faza 2: înlocuiți placeholder-ele cu paginile reale (câte un fișier în pages/admin/).
const NAV: NavItem[] = [
  { to: '/admin', label: 'Panou', icon: '▦', end: true },
  { to: '/admin/copii', label: 'Copii și părinți', icon: '☺' },
  { to: '/admin/profesori', label: 'Profesori', icon: '✎' },
  { to: '/admin/grupe', label: 'Grupe', icon: '◫' },
  { to: '/admin/abonamente', label: 'Abonamente', icon: '▤' },
  { to: '/admin/evenimente', label: 'Evenimente', icon: '★' },
  { to: '/admin/notificari', label: 'Notificări', icon: '✉' },
]

export default function AdminArea() {
  return (
    <RoleLayout nav={NAV}>
      <Routes>
        <Route index element={<Placeholder title="Panou admin" phase={2} />} />
        <Route path="copii/*" element={<Placeholder title="Copii și părinți" phase={2} />} />
        <Route path="profesori/*" element={<Placeholder title="Profesori" phase={2} />} />
        <Route path="grupe/*" element={<Placeholder title="Grupe" phase={2} />} />
        <Route path="abonamente/*" element={<Placeholder title="Abonamente" phase={2} />} />
        <Route path="evenimente/*" element={<Placeholder title="Evenimente" phase={2} />} />
        <Route path="notificari/*" element={<Placeholder title="Notificări WhatsApp" phase={6} />} />
        <Route path="*" element={<Placeholder title="Pagina nu există" backTo="/admin" />} />
      </Routes>
    </RoleLayout>
  )
}
