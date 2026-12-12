import type { Group, SubscriptionView } from '../../lib/types'

export const linkStyle = 'font-medium text-brand-700 hover:underline'
export const grades = ['Pregătitoare', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII']
export const days = ['Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă', 'Duminică']

export function schedule(group: Group) {
  const time = [group.start_time, group.end_time].filter(Boolean).map(t => t?.slice(0, 5)).join('–')
  return [group.weekdays.map(day => days[day - 1]).join(', '), time].filter(Boolean).join(' · ') || 'Orar nestabilit'
}

export function value(form: FormData, name: string) {
  return String(form.get(name) ?? '').trim()
}

export function matches(text: string, search: string) {
  const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  return normalize(text).includes(normalize(search.trim()))
}

export function date(iso: string) {
  return new Date(iso.length === 10 ? iso + 'T12:00' : iso).toLocaleDateString('ro-RO')
}

export function today() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

export function money(amount: number) {
  return amount.toLocaleString('ro-RO', { maximumFractionDigits: 2 }) + ' lei'
}

export function remaining(s: SubscriptionView) {
  if (s.sessions_left != null) return s.sessions_left === 1 ? '1 ședință rămasă' : s.sessions_left + ' ședințe rămase'
  if (s.days_left == null) return ''
  if (s.days_left < 0) return 'Încheiat la ' + date(s.end_date!)
  if (s.days_left === 0) return 'Expiră azi'
  return s.days_left === 1 ? '1 zi rămasă' : s.days_left + ' zile rămase'
}
