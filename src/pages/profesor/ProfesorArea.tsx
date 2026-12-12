import { Route, Routes } from 'react-router-dom'
import { RoleLayout, type NavItem } from '../../components/RoleLayout'
import { lazy } from 'react'
import Placeholder from '../Placeholder'
import { MyGroups, GroupPage } from './Groups'
import { EmptyState, PageHeader } from '../../components/ui'
import MyChildren from './MyChildren'
import { rosterTitle } from './roster'
import TeacherEvents from './TeacherEvents'

// Zona /profesor/*. Faza 3 (grupe, prezență, feedback) și faza 5 (fișe).
const Worksheets = lazy(() => import('./Worksheets'))
const NAV: NavItem[] = [
  { to: '/profesor', label: 'Grupele mele', icon: '◫', end: true },
  { to: '/profesor/copii', label: rosterTitle, icon: '☺' },
  { to: '/profesor/fise', label: 'Fișe', icon: '∑' },
  { to: '/profesor/evenimente', label: 'Evenimente', icon: '★' },
  { to: '/profesor/notificari', label: 'Notificări', icon: '✉' },
]

export default function ProfesorArea() {
  return (
    <RoleLayout nav={NAV}>
      <Routes>
        <Route index element={<MyGroups />} />
        <Route path="copii" element={<MyChildren />} />
        <Route path="evenimente" element={<TeacherEvents />} />
        <Route path="notificari" element={<>
          <PageHeader title="Notificări" />
          <EmptyState icon="✉" title="Nu ai notificări momentan" />
        </>} />
        <Route path="grupe/:id/prezenta" element={<GroupPage attendance />} />
        <Route path="grupe/:id" element={<GroupPage />} />
        <Route path="grupe/:id/istoric" element={<GroupPage />} />
        <Route path="fise/:id?" element={<Worksheets />} />
        <Route path="*" element={<Placeholder title="Pagina nu există" backTo="/profesor" />} />
      </Routes>
    </RoleLayout>
  )
}
