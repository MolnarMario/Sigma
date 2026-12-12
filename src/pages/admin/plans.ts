// Pachetele de abonament standard (tarifele curente din AbonamenteMateInt.csv).
// Alegerea unui pachet completează numărul de ședințe, prețul și valabilitatea; adminul le poate ajusta.

export type Level = 'primare' | 'gimnaziale'

export type Plan = {
  code: string
  name: string
  level: Level
  format: 'grup' | 'individual'
  sessions: number
  /** reducerea inițială, în procente */
  discount: number
  price: number
  /** valabilitatea în săptămâni; 'an' = până la sfârșitul anului școlar (30 iunie) */
  validity: number | 'an'
  minutes: number
}

const plan = (code: string, name: string, level: Level, format: Plan['format'], sessions: number,
  discount: number, price: number, validity: Plan['validity'], minutes: number): Plan =>
  ({ code, name, level, format, sessions, discount, price, validity, minutes })

export const plans: Plan[] = [
  plan('PG-B', 'BASIC', 'primare', 'grup', 4, 0, 460, 5, 90),
  plan('PG-S', 'STANDARD', 'primare', 'grup', 12, 5, 1311, 14, 90),
  plan('PG-P', 'PLUS', 'primare', 'grup', 24, 10, 2484, 26, 90),
  plan('PG-A', 'PREMIUM', 'primare', 'grup', 35, 15, 3422, 'an', 90),
  plan('PI-B', 'BASIC', 'primare', 'individual', 4, 0, 540, 5, 60),
  plan('PI-S', 'STANDARD', 'primare', 'individual', 12, 5, 1539, 14, 60),
  plan('GG-B', 'BASIC', 'gimnaziale', 'grup', 4, 0, 580, 5, 90),
  plan('GG-S', 'STANDARD', 'gimnaziale', 'grup', 12, 5, 1653, 14, 90),
  plan('GI-B', 'BASIC', 'gimnaziale', 'individual', 4, 0, 560, 5, 60),
  plan('GI-S', 'STANDARD', 'gimnaziale', 'individual', 12, 5, 1596, 14, 60),
]

/** Clasele I–IV sunt „primare”, V–VIII „gimnaziale”. */
export function levelOf(grade: number): Level {
  return grade <= 4 ? 'primare' : 'gimnaziale'
}

export function category(p: Pick<Plan, 'level' | 'format' | 'minutes'>) {
  const duration = p.minutes === 90 ? '1h 30 min' : p.minutes === 60 ? '1h' : p.minutes + ' min'
  return `${p.level === 'primare' ? 'Primare' : 'Gimnaziale'} · ${p.format === 'grup' ? 'grup' : 'individual'} · ${duration}`
}

/** Pachetele grupate pe categorii, cu cele potrivite clasei elevului primele. */
export function planGroups(grade?: number) {
  const groups = new Map<string, Plan[]>()
  for (const p of plans) groups.set(category(p), [...groups.get(category(p)) ?? [], p])
  const first = grade == null ? null : levelOf(grade)
  return [...groups].toSorted(([, a], [, b]) => Number(b[0].level === first) - Number(a[0].level === first))
}

export function perSession(p: Plan) {
  return Math.round(p.price / p.sessions * 100) / 100
}

/** Ultima zi de valabilitate pentru un pachet început la `start` (YYYY-MM-DD). */
export function validUntil(p: Plan, start: string) {
  const day = new Date(start + 'T00:00:00Z')
  if (Number.isNaN(day.getTime())) return ''
  if (p.validity === 'an') {
    // un abonament început din iulie încolo ține până la sfârșitul anului școlar următor
    const year = day.getUTCFullYear() + (day.getUTCMonth() >= 6 ? 1 : 0)
    return `${year}-06-30`
  }
  day.setUTCDate(day.getUTCDate() + p.validity * 7 - 1)
  return day.toISOString().slice(0, 10)
}
