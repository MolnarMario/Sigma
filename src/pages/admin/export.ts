// Exportul Excel al adminului: toate prezențele și toate abonamentele (plățile), pe două foi.
import { dbErrorRo } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { AttendanceStatus, SubscriptionStatus, SubscriptionView } from '../../lib/types'
import { downloadXlsx, type Sheet } from '../../lib/xlsx'
import { markLabel } from '../../lib/attendance'
import { today } from './admin'

type Mark = {
  status: AttendanceStatus
  subscription_id: string | null
  marked_at: string
  children: { full_name: string } | null
  sessions: { held_on: string; topic: string | null; groups: { name: string } | null } | null
}
type Payment = SubscriptionView & {
  children: { full_name: string; child_parents: { profiles: { full_name: string; phone: string | null } | null }[] } | null
  groups: { name: string } | null
}

const STATUS: Record<SubscriptionStatus, string> = {
  activ: 'Activ', expira_curand: 'Expiră curând', expirat: 'Expirat', viitor: 'Începe curând',
}

/** PostgREST întoarce cel mult 1000 de rânduri pe cerere, deci citim pe pagini. */
const PAGE = 1000

async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string; code?: string } | null }>) {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1)
    if (error) throw new Error(dbErrorRo(error))
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE) return rows
  }
}

export async function adminSheets(): Promise<Sheet[]> {
  const [marks, payments] = await Promise.all([
    // ordinea după cheia primară face paginarea stabilă; sortăm după dată mai jos
    all((from, to) => supabase.from('attendance')
      .select('status, subscription_id, marked_at, children(full_name), sessions(held_on, topic, groups(name))')
      .order('session_id').order('child_id').range(from, to).overrideTypes<Mark[], { merge: false }>()),
    all((from, to) => supabase.from('v_subscriptions')
      .select('*, children(full_name, child_parents(profiles(full_name, phone))), groups(name)')
      .order('start_date', { ascending: false }).order('id').range(from, to)
      .overrideTypes<Payment[], { merge: false }>()),
  ])
  const parents = (p: Payment) => (p.children?.child_parents ?? []).map(cp => cp.profiles).filter(x => x != null)
  return [
    {
      name: 'Prezențe',
      header: ['Data', 'Grupa', 'Elev', 'Prezență', 'Tema', 'Marcată la'],
      rows: marks
        .toSorted((a, b) => (b.sessions?.held_on ?? '').localeCompare(a.sessions?.held_on ?? '')
          || (a.sessions?.groups?.name ?? '').localeCompare(b.sessions?.groups?.name ?? '', 'ro')
          || (a.children?.full_name ?? '').localeCompare(b.children?.full_name ?? '', 'ro'))
        .map(m => [m.sessions && { date: m.sessions.held_on }, m.sessions?.groups?.name, m.children?.full_name,
          markLabel(m), m.sessions?.topic, { dateTime: m.marked_at }]),
    },
    {
      name: 'Plăți',
      header: ['Elev', 'Părinți', 'Telefon', 'Grupa', 'Abonament', 'De la', 'Până la', 'Ședințe incluse',
        'Ședințe folosite', 'Ședințe rămase', 'Preț (lei)', 'Achitat', 'Achitat la', 'Stare'],
      rows: payments.map(p => [p.children?.full_name, parents(p).map(x => x.full_name).join(', '),
        parents(p).map(x => x.phone).filter(Boolean).join(', '), p.groups?.name ?? 'Orice grupă',
        p.kind === 'sedinte' ? 'Pe ședințe' : 'Pe perioadă', { date: p.start_date }, p.end_date && { date: p.end_date },
        p.sessions_total, p.kind === 'sedinte' ? p.sessions_used : null, p.sessions_left,
        Number(p.price), p.paid, p.paid_at && { dateTime: p.paid_at }, STATUS[p.status]]),
    },
  ]
}

export async function downloadAdminReport() {
  downloadXlsx(`Sigma - prezențe și plăți - ${today()}.xlsx`, await adminSheets())
}
