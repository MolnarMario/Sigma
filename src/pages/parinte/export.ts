import { dbErrorRo } from '../../lib/query'
import { supabase } from '../../lib/supabase'
import type { Attendance, Session, SubmissionView, SubscriptionStatus, SubscriptionView } from '../../lib/types'
import { downloadXlsx, type Sheet } from '../../lib/xlsx'
import { markLabel } from '../../lib/attendance'
import { today } from '../admin/admin'

type Mark = Pick<Attendance, 'status' | 'subscription_id'> & { sessions: Pick<Session, 'held_on' | 'topic'> & { groups: { name: string } | null } | null }

const STATUS: Record<SubscriptionStatus, string> = {
  activ: 'Activ', expira_curand: 'Expiră curând', expirat: 'Expirat', viitor: 'Începe curând',
}

/** Situația unui copil pe trei foi: prezențe, scorurile la fișe și plățile abonamentelor. */
export async function childSheets(childId: string): Promise<Sheet[]> {
  const [marks, sheets, subscriptions] = await Promise.all([
    supabase.from('attendance').select('status, subscription_id, sessions(held_on, topic, groups(name))').eq('child_id', childId)
      .overrideTypes<Mark[], { merge: false }>(),
    supabase.from('v_submissions').select('*').eq('child_id', childId).order('due_at', { ascending: false })
      .overrideTypes<SubmissionView[], { merge: false }>(),
    supabase.from('v_subscriptions').select('*').eq('child_id', childId).order('start_date', { ascending: false })
      .overrideTypes<SubscriptionView[], { merge: false }>(),
  ])
  const error = marks.error ?? sheets.error ?? subscriptions.error
  if (error) throw new Error(dbErrorRo(error))
  return [
    {
      name: 'Prezențe',
      header: ['Data', 'Grupa', 'Tema', 'Prezență'],
      rows: (marks.data ?? [])
        // cele mai recente ședințe primele (data vine din tabelul legat, deci sortăm aici)
        .toSorted((a, b) => (b.sessions?.held_on ?? '').localeCompare(a.sessions?.held_on ?? ''))
        .map(m => [m.sessions && { date: m.sessions.held_on }, m.sessions?.groups?.name, m.sessions?.topic,
          markLabel(m)]),
    },
    {
      name: 'Scoruri fișe',
      header: ['Fișa', 'Termen', 'Predată la', 'Scor', 'Punctaj maxim', 'Procent (%)', 'Stare'],
      rows: (sheets.data ?? []).map(s => [s.worksheet_title, s.due_at && { dateTime: s.due_at },
        s.submitted_at && { dateTime: s.submitted_at }, s.score, s.max_score, s.percent,
        s.submitted_at ? 'Predată' : s.started_at ? 'În lucru' : 'Neîncepută']),
    },
    {
      name: 'Plăți',
      header: ['Abonament', 'De la', 'Până la', 'Ședințe incluse', 'Ședințe folosite', 'Ședințe rămase',
        'Preț (lei)', 'Achitat', 'Achitat la', 'Stare'],
      rows: (subscriptions.data ?? []).map(s => [s.kind === 'sedinte' ? 'Pe ședințe' : 'Pe perioadă',
        { date: s.start_date }, s.end_date && { date: s.end_date },
        s.sessions_total, s.kind === 'sedinte' ? s.sessions_used : null, s.sessions_left,
        Number(s.price), s.paid, s.paid_at && { dateTime: s.paid_at }, STATUS[s.status]]),
    },
  ]
}

export async function downloadChildReport(child: { id: string; full_name: string }) {
  downloadXlsx(`Sigma - ${child.full_name} - ${today()}.xlsx`, await childSheets(child.id))
}
