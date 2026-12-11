import { Route, Routes } from 'react-router-dom'
import { RoleLayout, type NavItem } from '../../components/RoleLayout'
import Placeholder from '../Placeholder'

// Zona /profesor/*. Faza 3 (grupe, prezență, feedback) și faza 5 (fișe).
const NAV: NavItem[] = [
  { to: '/profesor', label: 'Grupele mele', icon: '◫', end: true },
  { to: '/profesor/fise', label: 'Fișe', icon: '∑' },
]

export default function ProfesorArea() {
  return (
    <RoleLayout nav={NAV}>
      <Routes>
        <Route index element={<Placeholder title="Grupele mele" phase={3} />} />
        <Route path="grupe/:id/prezenta" element={<Placeholder title="Prezență" phase={3} />} />
        <Route path="grupe/:id/*" element={<Placeholder title="Grupă" phase={3} />} />
        <Route path="fise/*" element={<Placeholder title="Fișe" phase={5} />} />
        <Route path="*" element={<Placeholder title="Pagina nu există" backTo="/profesor" />} />
      </Routes>
    </RoleLayout>
  )
}
