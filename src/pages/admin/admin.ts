import type { EventKind, Group, SubscriptionView } from '../../lib/types'

export const linkStyle = 'font-medium text-brand-700 hover:underline'
/** Numele clasei, după numărul ei: 0 (pregătitoare) … VIII. */
export const grades = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII']
/** Clasele unui elev: 0–VIII. */
export const gradeOptions = grades.map((name, grade) => ({ grade, name }))
/** Clasele pentru care se fac grupe: 0–VI (VII și VIII rămân fără grupe deocamdată). */
export const groupGradeOptions = gradeOptions.filter(g => g.grade <= 6)
export const days = ['Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă', 'Duminică']
export const eventKinds: Record<EventKind, string> = { atelier: 'Atelier', concurs: 'Concurs', serbare: 'Serbare', altul: 'Altul' }

type Times = Pick<Group, 'start_time' | 'end_time'> & { day_times?: Group['day_times'] | null }

/** Orele unei grupe într-o zi (1 = luni … 7 = duminică): cele proprii zilei, altfel cele comune. */
export function dayTime(group: Times, day: number) {
  const own = group.day_times?.[day]
  return own ?? { start: group.start_time?.slice(0, 5) ?? null, end: group.end_time?.slice(0, 5) ?? null }
}

/** Grupa are ore diferite în zile diferite? */
export function variesByDay(group: Times & Pick<Group, 'weekdays'>) {
  const times = group.weekdays.map(day => { const t = dayTime(group, day); return t.start + '–' + t.end })
  return new Set(times).size > 1
}

function span({ start, end }: { start: string | null; end: string | null }) {
  return [start, end].filter(Boolean).join('–')
}

export function schedule(group: Times & Pick<Group, 'weekdays'>) {
  const weekdays = group.weekdays.toSorted((a, b) => a - b)
  if (variesByDay(group)) return weekdays.map(day => [days[day - 1], span(dayTime(group, day))].filter(Boolean).join(' ')).join(', ')
  const time = span(dayTime(group, weekdays[0] ?? 0))
  return [weekdays.map(day => days[day - 1]).join(', '), time].filter(Boolean).join(' · ') || 'Orar nestabilit'
}

/** Grupele ordonate după cât de aproape e clasa lor de clasa elevului; cele fără clasă la final. */
export function byGrade<G extends Pick<Group, 'name' | 'grade'>>(groups: G[], grade: number) {
  const distance = (g: G) => g.grade == null ? Infinity : Math.abs(g.grade - grade)
  return groups.toSorted((a, b) => distance(a) - distance(b) || a.name.localeCompare(b.name, 'ro'))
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
