import { Route, Routes } from 'react-router-dom'
import { RoleLayout, type NavItem } from '../../components/RoleLayout'
import Placeholder from '../Placeholder'
import Dashboard from './Dashboard'
import Children from './Children'
import ChildDetails from './ChildDetails'
import Teachers from './Teachers'
import Groups from './Groups'
import Subscriptions from './Subscriptions'
import Events from './Events'
import Notifications from './Notifications'

const NAV: NavItem[] = [
  { to: '/admin', label: 'Panou', icon: '▦', end: true },
  { to: '/admin/elevi', label: 'Elevi și părinți', icon: '☺' },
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
        <Route index element={<Dashboard />} />
        <Route path="elevi" element={<Children />} />
        <Route path="elevi/:id" element={<ChildDetails />} />
        <Route path="profesori" element={<Teachers />} />
        <Route path="grupe" element={<Groups />} />
        <Route path="abonamente" element={<Subscriptions />} />
        <Route path="evenimente" element={<Events />} />
        <Route path="notificari" element={<Notifications />} />
        <Route path="*" element={<Placeholder title="Pagina nu există" backTo="/admin" />} />
      </Routes>
    </RoleLayout>
  )
}
