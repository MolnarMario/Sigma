// Prezență restantă („pe datorie”): copilul a participat, dar ședința nu e acoperită de un abonament.
// Baza de date lasă atunci attendance.subscription_id gol (vezi migrația prezenta_restanta).
import type { Attendance } from './types'

type Mark = Pick<Attendance, 'status' | 'subscription_id'>

export function isOwed(mark: Mark) {
  return mark.status === 'prezent' && !mark.subscription_id
}

export function markLabel(mark: Mark) {
  if (mark.status === 'absent') return 'Absent'
  return isOwed(mark) ? 'Prezent (ședință restantă)' : 'Prezent'
}
